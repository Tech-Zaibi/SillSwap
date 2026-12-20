import { NotFoundError, UnauthorizedError, ValidationError } from '../../src/domain/errors.js';
import { STATUS } from '../../src/domain/taskStatus.js';
import { validateReview, assertValid } from '../../src/utils/validators.js';
import { newId, nowIso } from '../db/database.js';

export class ReviewService {
  constructor(db, reviewRepo, taskRepo, notificationService) {
    this.db = db;
    this.reviewRepo = reviewRepo;
    this.taskRepo = taskRepo;
    this.notificationService = notificationService;
  }

  async addReview(taskId, reviewerId, { rating, comment = '' }) {
    assertValid(validateReview({ rating }));
    let review;
    let notification;

    await this.db.transaction(async (tx) => {
      const task = await this.taskRepo.findById(taskId, tx, { forUpdate: true });
      if (!task) throw new NotFoundError('Task not found.');
      if (![task.requesterId, task.providerId].includes(reviewerId)) {
        throw new UnauthorizedError('Only a participant in this task can leave a review.');
      }
      if (task.status !== STATUS.COMPLETED) {
        throw new ValidationError('You can review only after the task is completed.');
      }
      const revieweeId = reviewerId === task.requesterId ? task.providerId : task.requesterId;
      const existing = await this.reviewRepo.findByTaskId(taskId, tx);
      if (existing.some((item) => item.reviewerId === reviewerId)) {
        throw new ValidationError('You already reviewed this task.');
      }

      const reviews = await this.reviewRepo.create(
        {
          id: newId('r'),
          taskId,
          revieweeId,
          reviewerId,
          rating,
          comment: (comment || '').trim(),
          createdAt: nowIso(),
        },
        tx
      );
      if (reviewerId === task.requesterId) {
        await this.taskRepo.markReviewed(taskId, tx);
      }
      review = reviews.find((item) => item.reviewerId === reviewerId);
      notification = await this.notificationService.createInTx(
        tx,
        revieweeId,
        `You received a ${rating}-star review for "${task.title}".`,
        `/users/${revieweeId}`
      );
    });

    this.notificationService.publish(notification);
    return review;
  }

  async getReviewsForUser(userId) {
    return this.reviewRepo.listByProvider(userId);
  }

  async getReviewForTask(taskId) {
    return this.reviewRepo.findByTaskId(taskId);
  }

  async getRating(userId) {
    return this.reviewRepo.getRating(userId);
  }
}
