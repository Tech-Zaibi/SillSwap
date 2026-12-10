import fs from 'node:fs/promises';
import { User } from '../../src/domain/models/User.js';
import { InvalidTransitionError, NotFoundError, UnauthorizedError, ValidationError } from '../../src/domain/errors.js';
import { STATUS, assertTransition } from '../../src/domain/taskStatus.js';
import { MAX_REVISIONS } from '../../src/domain/constants.js';
import { validateSubmission, validateFiles, assertValid } from '../../src/utils/validators.js';
import { newId, nowIso } from '../db/database.js';

function allow(condition, message = 'You are not allowed to do this.') {
  if (!condition) throw new UnauthorizedError(message);
}

async function unlinkQuietly(paths) {
  await Promise.all((paths || []).map((p) => fs.unlink(p).catch(() => {})));
}

const todayDate = () => new Date().toISOString().slice(0, 10);

export class EscrowService {
  constructor(db, taskRepo, userRepo, walletService, notificationService) {
    this.db = db;
    this.taskRepo = taskRepo;
    this.userRepo = userRepo;
    this.walletService = walletService;
    this.notificationService = notificationService;
  }

  async #loadUser(id, tx, options) {
    const rec = await this.userRepo.findById(id, tx, options);
    if (!rec) throw new NotFoundError('User not found.');
    return User.fromRecord(rec);
  }

  async #loadTwoUsersLocked(idA, idB, tx) {
    const ordered = [idA, idB].sort();
    const first = await this.#loadUser(ordered[0], tx, { forUpdate: true });
    const second = ordered[1] === ordered[0] ? first : await this.#loadUser(ordered[1], tx, { forUpdate: true });
    return idA === ordered[0] ? [first, second] : [second, first];
  }

  async acceptApplication(taskId, applicationId, actorId) {
    const pendingNotifications = [];
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');
      allow(task.requesterId === actorId, 'Only the requester can accept applications.');
      if (task.deadline < todayDate()) {
        throw new ValidationError('This task deadline has passed. Update the deadline before accepting an applicant.');
      }

      const app = task.applications.find((a) => a.id === applicationId);
      if (!app) throw new NotFoundError('Application not found.');
      assertTransition(task.status, STATUS.ASSIGNED);

      const requester = await this.#loadUser(actorId, tx, { forUpdate: true });
      requester.wallet.lock(task.reward);

      const at = nowIso();
      await this.userRepo.updateWallet(requester.id, requester.wallet.toJSON(), tx);
      await this.taskRepo.acceptApplication(
        taskId,
        app.id,
        app.providerId,
        STATUS.ASSIGNED,
        `${task.reward} tokens locked in escrow`,
        at,
        tx
      );
      await this.walletService.log(actorId, 'locked', task.reward, task.id, `Escrow for "${task.title}"`, tx);

      pendingNotifications.push(
        await this.notificationService.createInTx(
          tx,
          app.providerId,
          `You were selected for "${task.title}". ${task.reward} tokens are locked in escrow.`,
          `/tasks/${task.id}`
        )
      );
      for (const rejected of task.applications.filter((a) => a.id !== app.id)) {
        pendingNotifications.push(
          await this.notificationService.createInTx(
            tx,
            rejected.providerId,
            `Another applicant was chosen for "${task.title}".`,
            `/tasks/${task.id}`
          )
        );
      }
    });
    this.notificationService.publish(pendingNotifications);
  }

  async startWork(taskId, actorId) {
    let notification;
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');
      allow(task.providerId === actorId, 'Only the assigned provider can start this task.');
      assertTransition(task.status, STATUS.IN_PROGRESS);

      await this.taskRepo.updateStatus(taskId, STATUS.IN_PROGRESS, 'Provider started work', nowIso(), tx);
      notification = await this.notificationService.createInTx(
        tx,
        task.requesterId,
        `Work has started on "${task.title}".`,
        `/tasks/${task.id}`
      );
    });
    this.notificationService.publish(notification);
  }

  async submitWork(taskId, actorId, { text, link = '', files = [] }) {
    const uploadedPaths = files.map((f) => f.path).filter(Boolean);
    let notification;

    try {
      await this.db.transaction(async (tx) => {
        const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
        if (!task) throw new NotFoundError('Task not found.');
        allow(task.providerId === actorId, 'Only the assigned provider can submit work.');

        const normalizedFiles = files.map((f) => ({
          name: f.originalname || f.name,
          size: f.size,
          type: f.mimetype || f.type || 'application/octet-stream',
          storagePath: f.path,
        }));
        assertValid({ ...validateSubmission({ text }), ...validateFiles(normalizedFiles) });
        assertTransition(task.status, STATUS.SUBMITTED);

        let filesToSave;
        if (normalizedFiles.length > 0) {
          filesToSave = normalizedFiles.map((f) => ({ id: newId('f'), ...f }));
        } else {
          const existingFiles = await this.taskRepo.listSubmissionFilesForTask(taskId, tx);
          const prevIds = new Set((task.submission?.files || []).map((f) => f.id));
          filesToSave = existingFiles
            .filter((f) => prevIds.has(f.id))
            .map((f) => ({
              id: newId('f'),
              name: f.name,
              size: Number(f.size),
              type: f.mime_type,
              storagePath: f.storage_path,
            }));
        }

        const submittedAt = nowIso();
        const roundNo = (task.submission?.roundNo || 0) + 1;
        await this.taskRepo.saveSubmission(
          {
            id: newId('sub'),
            taskId,
            roundNo,
            text: text.trim(),
            link: (link || '').trim(),
            files: filesToSave,
            submittedAt,
          },
          tx
        );
        await this.taskRepo.updateStatus(taskId, STATUS.SUBMITTED, 'Work submitted', submittedAt, tx);

        notification = await this.notificationService.createInTx(
          tx,
          task.requesterId,
          `Work was submitted for "${task.title}". Please review it.`,
          `/tasks/${task.id}`
        );
      });
    } catch (err) {
      await unlinkQuietly(uploadedPaths);
      throw err;
    }

    this.notificationService.publish(notification);
  }

  async approveWork(taskId, actorId) {
    let notification;
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');
      allow(task.requesterId === actorId, 'Only the requester can approve the work.');
      assertTransition(task.status, STATUS.COMPLETED);

      const [requester, provider] = await this.#loadTwoUsersLocked(task.requesterId, task.providerId, tx);
      requester.wallet.releaseTo(provider.wallet, task.reward);

      const at = nowIso();
      await this.userRepo.updateWallet(requester.id, requester.wallet.toJSON(), tx);
      await this.userRepo.updateWallet(provider.id, provider.wallet.toJSON(), tx);
      await this.taskRepo.updateStatus(
        taskId,
        STATUS.COMPLETED,
        `${task.reward} tokens released to ${provider.name}`,
        at,
        tx
      );
      await this.walletService.log(requester.id, 'spent', task.reward, task.id, `Paid for "${task.title}"`, tx);
      await this.walletService.log(provider.id, 'earned', task.reward, task.id, `Completed "${task.title}"`, tx);

      notification = await this.notificationService.createInTx(
        tx,
        provider.id,
        `Your work on "${task.title}" was approved. You earned ${task.reward} tokens.`,
        '/wallet'
      );
    });
    this.notificationService.publish(notification);
  }

  async requestRevision(taskId, actorId, note) {
    let notification;
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');
      allow(task.requesterId === actorId, 'Only the requester can request a revision.');
      if (!note || note.trim().length < 5) {
        throw new ValidationError(undefined, { text: 'Explain what should change (5+ characters).' });
      }
      assertTransition(task.status, STATUS.IN_PROGRESS);
      if (task.revisionCount >= MAX_REVISIONS) {
        throw new ValidationError(
          `You already used ${MAX_REVISIONS} revision rounds. Raise a dispute if the work is still not acceptable.`
        );
      }

      const trimmed = note.trim();
      await this.taskRepo.updateStatus(
        taskId,
        STATUS.IN_PROGRESS,
        `Revision requested: ${trimmed}`,
        nowIso(),
        tx,
        { revisionCount: task.revisionCount + 1, revisionNote: trimmed }
      );

      notification = await this.notificationService.createInTx(
        tx,
        task.providerId,
        `Changes were requested on "${task.title}".`,
        `/tasks/${task.id}`
      );
    });
    this.notificationService.publish(notification);
  }

  async raiseDispute(taskId, actorId, reason) {
    const pendingNotifications = [];
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');
      allow(
        actorId === task.requesterId || actorId === task.providerId,
        'Only people on this task can raise a dispute.'
      );
      if (!reason || reason.trim().length < 10) {
        throw new ValidationError(undefined, { text: 'Explain the problem in at least 10 characters.' });
      }
      assertTransition(task.status, STATUS.DISPUTED);

      const trimmed = reason.trim();
      const at = nowIso();
      await this.taskRepo.createDispute(
        { id: newId('d'), taskId, raisedBy: actorId, reason: trimmed, createdAt: at },
        tx
      );
      await this.taskRepo.updateStatus(taskId, STATUS.DISPUTED, `Dispute raised: ${trimmed}`, at, tx);

      const other = actorId === task.requesterId ? task.providerId : task.requesterId;
      pendingNotifications.push(
        await this.notificationService.createInTx(
          tx,
          other,
          `A dispute was raised on "${task.title}". You can submit your response.`,
          `/tasks/${task.id}`
        )
      );
      const admins = await this.userRepo.listAdmins(tx);
      for (const a of admins) {
        pendingNotifications.push(
          await this.notificationService.createInTx(tx, a.id, `New dispute on "${task.title}".`, '/admin')
        );
      }
    });
    this.notificationService.publish(pendingNotifications);
  }

  async submitDisputeRebuttal(taskId, actorId, rebuttal) {
    const pendingNotifications = [];
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');
      allow(
        actorId === task.requesterId || actorId === task.providerId,
        'Only people on this task can respond to a dispute.'
      );
      if (task.status !== STATUS.DISPUTED) {
        throw new ValidationError('This task is not currently under dispute.');
      }
      if (task.disputedBy === actorId) {
        throw new ValidationError('Only the other party can submit a dispute response.');
      }
      if (task.disputeRebuttal) {
        throw new ValidationError('A response has already been submitted for this dispute.');
      }
      if (!rebuttal || rebuttal.trim().length < 10) {
        throw new ValidationError(undefined, { text: 'Explain your side in at least 10 characters.' });
      }

      const trimmed = rebuttal.trim();
      await this.taskRepo.addDisputeRebuttal(
        taskId,
        { rebuttal: trimmed, rebuttalBy: actorId, rebuttalAt: nowIso() },
        tx
      );

      if (task.disputedBy) {
        pendingNotifications.push(
          await this.notificationService.createInTx(
            tx,
            task.disputedBy,
            `A response was added to the dispute on "${task.title}".`,
            `/tasks/${task.id}`
          )
        );
      }
      const admins = await this.userRepo.listAdmins(tx);
      for (const a of admins) {
        pendingNotifications.push(
          await this.notificationService.createInTx(tx, a.id, `Dispute response submitted for "${task.title}".`, '/admin')
        );
      }
    });
    this.notificationService.publish(pendingNotifications);
  }

  async cancelTask(taskId, actorId) {
    let notification;
    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');
      allow(task.requesterId === actorId, 'Only the requester can cancel this task.');

      const overdueInProgress = task.status === STATUS.IN_PROGRESS && task.deadline < todayDate();
      if (!overdueInProgress) {
        assertTransition(task.status, STATUS.CANCELLED);
      }

      const hasEscrow = task.status === STATUS.ASSIGNED || overdueInProgress;
      if (hasEscrow) {
        const requester = await this.#loadUser(actorId, tx, { forUpdate: true });
        requester.wallet.refund(task.reward);
        await this.userRepo.updateWallet(requester.id, requester.wallet.toJSON(), tx);
        await this.walletService.log(actorId, 'refund', task.reward, task.id, `Refund for "${task.title}"`, tx);
      }

      await this.taskRepo.updateStatus(
        taskId,
        STATUS.CANCELLED,
        overdueInProgress
          ? 'Cancelled after missed deadline, tokens refunded'
          : hasEscrow
            ? 'Cancelled, tokens refunded'
            : 'Cancelled by requester',
        nowIso(),
        tx
      );

      if (hasEscrow && task.providerId) {
        notification = await this.notificationService.createInTx(
          tx,
          task.providerId,
          `"${task.title}" was cancelled by the requester.`,
          `/tasks/${task.id}`
        );
      }
    });
    if (notification) this.notificationService.publish(notification);
  }

  async resolveDispute(taskId, adminId, decision, { providerShare, note = '' } = {}) {
    const pendingNotifications = [];
    await this.db.transaction(async (tx) => {
      const admin = await this.#loadUser(adminId, tx);
      allow(admin.can('resolveDisputes'), 'Only administrators can resolve disputes.');
      if (!['release', 'refund', 'split'].includes(decision)) {
        throw new ValidationError('Choose release, refund, or split.');
      }

      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');

      const nextStatus = decision === 'refund' ? STATUS.CANCELLED : STATUS.COMPLETED;
      assertTransition(task.status, nextStatus);

      const [requester, provider] = await this.#loadTwoUsersLocked(task.requesterId, task.providerId, tx);
      const at = nowIso();
      let resolvedShare = decision === 'release' ? task.reward : 0;

      if (decision === 'release') {
        requester.wallet.releaseTo(provider.wallet, task.reward);
        await this.userRepo.updateWallet(requester.id, requester.wallet.toJSON(), tx);
        await this.userRepo.updateWallet(provider.id, provider.wallet.toJSON(), tx);
        await this.taskRepo.updateStatus(
          taskId,
          STATUS.COMPLETED,
          `Admin released ${task.reward} tokens to ${provider.name}`,
          at,
          tx
        );
        await this.walletService.log(requester.id, 'spent', task.reward, task.id, `Dispute resolved for "${task.title}"`, tx);
        await this.walletService.log(provider.id, 'earned', task.reward, task.id, `Dispute resolved for "${task.title}"`, tx);
      } else if (decision === 'refund') {
        requester.wallet.refund(task.reward);
        await this.userRepo.updateWallet(requester.id, requester.wallet.toJSON(), tx);
        await this.taskRepo.updateStatus(
          taskId,
          STATUS.CANCELLED,
          `Admin refunded ${task.reward} tokens to ${requester.name}`,
          at,
          tx
        );
        await this.walletService.log(requester.id, 'refund', task.reward, task.id, `Dispute refund for "${task.title}"`, tx);
      } else {
        if (task.reward < 2) {
          throw new ValidationError('A task reward must be at least 2 tokens to split.');
        }
        const share = providerShare !== undefined ? Number(providerShare) : Math.floor(task.reward / 2);
        if (!Number.isInteger(share) || share <= 0 || share >= task.reward) {
          throw new ValidationError(`Provider share must be a whole number between 1 and ${task.reward - 1}.`);
        }
        resolvedShare = share;
        const refundAmount = task.reward - share;
        requester.wallet.releaseTo(provider.wallet, share);
        requester.wallet.refund(refundAmount);
        await this.userRepo.updateWallet(requester.id, requester.wallet.toJSON(), tx);
        await this.userRepo.updateWallet(provider.id, provider.wallet.toJSON(), tx);
        await this.taskRepo.updateStatus(
          taskId,
          STATUS.COMPLETED,
          `Admin split escrow: ${share} to ${provider.name}, ${refundAmount} refunded to ${requester.name}`,
          at,
          tx
        );
        await this.walletService.log(requester.id, 'spent', share, task.id, `Split dispute payment for "${task.title}"`, tx);
        await this.walletService.log(provider.id, 'earned', share, task.id, `Split dispute earnings for "${task.title}"`, tx);
        await this.walletService.log(requester.id, 'refund', refundAmount, task.id, `Split dispute refund for "${task.title}"`, tx);
      }

      await this.taskRepo.resolveDispute(
        taskId,
        {
          resolution: decision,
          providerShare: resolvedShare,
          resolutionNote: (note || '').trim(),
          resolvedBy: adminId,
          resolvedAt: at,
        },
        tx
      );

      const msg =
        decision === 'release'
          ? `The dispute on "${task.title}" was resolved: tokens released to the provider.`
          : decision === 'refund'
            ? `The dispute on "${task.title}" was resolved: tokens refunded to the requester.`
            : `The dispute on "${task.title}" was split: ${resolvedShare} tokens to the provider and ${task.reward - resolvedShare} refunded.`;

      pendingNotifications.push(await this.notificationService.createInTx(tx, requester.id, msg, `/tasks/${task.id}`));
      pendingNotifications.push(await this.notificationService.createInTx(tx, provider.id, msg, `/tasks/${task.id}`));
    });
    this.notificationService.publish(pendingNotifications);
  }
}
