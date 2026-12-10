import { User } from '../../src/domain/models/User.js';
import { NotFoundError, UnauthorizedError, ValidationError } from '../../src/domain/errors.js';
import { STATUS } from '../../src/domain/taskStatus.js';
import { validateTask, validateApplication, assertValid } from '../../src/utils/validators.js';
import { newId, nowIso } from '../db/database.js';

const todayDate = () => new Date().toISOString().slice(0, 10);

export class TaskService {
  constructor(db, taskRepo, userRepo, messageRepo, notificationService, hub, walletService) {
    this.db = db;
    this.taskRepo = taskRepo;
    this.userRepo = userRepo;
    this.messageRepo = messageRepo;
    this.notificationService = notificationService;
    this.hub = hub;
    this.walletService = walletService;
  }

  async createTask(userId, data) {
    assertValid(validateTask(data));
    let task;
    await this.db.transaction(async (tx) => {
      const ownerRec = await this.userRepo.findById(userId, tx, { forUpdate: true });
      if (!ownerRec || ownerRec.role !== 'user' || ownerRec.suspended) {
        throw new UnauthorizedError('Your account cannot post tasks.');
      }
      if (!ownerRec.emailVerified) {
        throw new UnauthorizedError('Verify your student email before posting a task.');
      }
      const owner = User.fromRecord(ownerRec);
      owner.wallet.lock(Number(data.reward));
      await this.userRepo.updateWallet(owner.id, owner.wallet.toJSON(), tx);
      const taskData = {
        id: newId('t'),
        requesterId: userId,
        title: data.title.trim(),
        description: data.description.trim(),
        category: data.category,
        deliverables: data.deliverables.trim(),
        acceptanceCriteria: data.acceptanceCriteria.trim(),
        estimatedHours: Number(data.estimatedHours),
        reward: Number(data.reward),
        deadline: data.deadline,
        status: STATUS.OPEN,
        createdAt: nowIso(),
      };
      task = await this.taskRepo.create(taskData, tx);
      await this.walletService.log(userId, 'locked', taskData.reward, taskData.id, `Escrow for "${taskData.title}"`, tx);
    });
    return task;
  }

  async updateTask(taskId, actorId, data) {
    assertValid(validateTask(data));
    let updated;
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('This task does not exist.');
      if (task.requesterId !== actorId) {
        throw new UnauthorizedError('Only the requester can edit this task.');
      }
      if (task.status !== STATUS.OPEN) {
        throw new ValidationError('Only open tasks can be edited.');
      }
      const requester = User.fromRecord(await this.userRepo.findById(actorId, tx, { forUpdate: true }));
      const rewardDelta = Number(data.reward) - task.reward;
      if (!task.escrowReserved) {
        requester.wallet.lock(Number(data.reward));
        await this.walletService.log(actorId, 'locked', Number(data.reward), task.id, `Escrow for "${task.title}"`, tx);
      } else if (rewardDelta > 0) {
        requester.wallet.lock(rewardDelta);
        await this.walletService.log(actorId, 'locked', rewardDelta, task.id, `Additional escrow for "${task.title}"`, tx);
      } else if (rewardDelta < 0) {
        requester.wallet.refund(-rewardDelta);
        await this.walletService.log(actorId, 'refund', -rewardDelta, task.id, `Reward reduction for "${task.title}"`, tx);
      }
      if (!task.escrowReserved || rewardDelta !== 0) {
        await this.userRepo.updateWallet(requester.id, requester.wallet.toJSON(), tx);
      }
      updated = await this.taskRepo.updateOpenTask(
        taskId,
        {
          title: data.title.trim(),
          description: data.description.trim(),
          category: data.category,
          deliverables: data.deliverables.trim(),
          acceptanceCriteria: data.acceptanceCriteria.trim(),
          estimatedHours: Number(data.estimatedHours),
          reward: Number(data.reward),
          deadline: data.deadline,
        },
        nowIso(),
        tx
      );
    });
    return updated;
  }

  async listTasks(filters = {}) {
    return this.taskRepo.list(filters);
  }

  async listTasksPaged(filters = {}) {
    return this.taskRepo.listPaged(filters);
  }

  async getTask(id) {
    const task = await this.taskRepo.findById(id);
    if (!task) throw new NotFoundError('This task does not exist or was removed.');
    return task;
  }

  async applyToTask(taskId, providerId, message) {
    assertValid(validateApplication(message));

    let notification;
    let updatedTask;
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('This task does not exist.');

      const userRec = await this.userRepo.findById(providerId, tx);
      if (!userRec || userRec.role !== 'user' || userRec.suspended) {
        throw new UnauthorizedError('Your account cannot apply to tasks.');
      }
      if (!userRec.emailVerified) {
        throw new UnauthorizedError('Verify your student email before applying to tasks.');
      }
      if (task.status !== STATUS.OPEN) {
        throw new ValidationError('This task is no longer open.');
      }
      if (task.deadline < todayDate()) {
        throw new ValidationError('This task deadline has passed.');
      }
      if (task.requesterId === providerId) {
        throw new ValidationError('You cannot apply to your own task.');
      }
      if (task.applications.some((a) => a.providerId === providerId)) {
        throw new ValidationError('You already applied to this task.');
      }

      await this.taskRepo.addApplication(
        {
          id: newId('a'),
          taskId,
          providerId,
          message: message.trim(),
          createdAt: nowIso(),
        },
        tx
      );

      notification = await this.notificationService.createInTx(
        tx,
        task.requesterId,
        `${userRec.name} applied to "${task.title}".`,
        `/tasks/${task.id}`
      );
      updatedTask = await this.taskRepo.findById(taskId, tx);
    });

    this.notificationService.publish(notification);
    return updatedTask;
  }

  async withdrawApplication(taskId, providerId) {
    let notification;
    let updatedTask;
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('This task does not exist.');
      if (task.status !== STATUS.OPEN) {
        throw new ValidationError('You can only withdraw while the task is still open.');
      }
      const existing = task.applications.find((a) => a.providerId === providerId && a.status === 'pending');
      if (!existing) throw new NotFoundError('No pending application found.');

      await this.taskRepo.removeApplication(taskId, providerId, tx);
      const userRec = await this.userRepo.findById(providerId, tx);
      notification = await this.notificationService.createInTx(
        tx,
        task.requesterId,
        `${userRec?.name || 'An applicant'} withdrew their application from "${task.title}".`,
        `/tasks/${task.id}`
      );
      updatedTask = await this.taskRepo.findById(taskId, tx);
    });
    this.notificationService.publish(notification);
    return updatedTask;
  }

  async listMyTasks(userId) {
    const all = await this.taskRepo.listForUser(userId);
    return {
      posted: all.filter((t) => t.requesterId === userId),
      working: all.filter((t) => t.providerId === userId),
      applied: all.filter((t) => t.providerId !== userId && t.applications.some((a) => a.providerId === userId)),
    };
  }

  async #assertChatParticipant(taskId, actor) {
    const task = await this.taskRepo.findById(taskId);
    if (!task) throw new NotFoundError('Task not found.');
    const allowed =
      actor &&
      (actor.role === 'admin' || actor.id === task.requesterId || (task.providerId && actor.id === task.providerId));
    if (!allowed) {
      throw new UnauthorizedError('Only people involved in this task can access its messages.');
    }
    return task;
  }

  async getMessages(taskId, actor) {
    await this.#assertChatParticipant(taskId, actor);
    return this.messageRepo.listByTask(taskId);
  }

  async postMessage(taskId, actor, text) {
    const task = await this.#assertChatParticipant(taskId, actor);
    const clean = (text || '').trim();
    if (!clean) {
      throw new ValidationError(undefined, { text: 'Write a message before sending.' });
    }
    if (clean.length > 2000) {
      throw new ValidationError(undefined, { text: 'Message must be 2000 characters or less.' });
    }

    const msg = await this.messageRepo.create({
      id: newId('m'),
      taskId,
      senderId: actor.id,
      text: clean,
      createdAt: nowIso(),
    });

    const recipients = [task.requesterId, task.providerId].filter((id) => id && id !== actor.id);
    for (const recipientId of recipients) {
      this.hub.push(recipientId, 'task_message', { taskId, message: msg });
      await this.notificationService.notify(
        recipientId,
        `${actor.name} sent a message on "${task.title}".`,
        `/tasks/${task.id}`
      );
    }
    return msg;
  }
}
