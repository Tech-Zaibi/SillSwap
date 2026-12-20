import { BaseRepository, toIso } from './BaseRepository.js';

export class ReviewRepository extends BaseRepository {
  #map(row) {
    return {
      id: row.id,
      taskId: row.task_id,
      reviewerId: row.reviewer_id,
      revieweeId: row.reviewee_id,
      reviewerName: row.reviewer_name || 'User',
      revieweeName: row.reviewee_name || 'User',
      taskTitle: row.task_title || '',
      rating: Number(row.rating),
      comment: row.comment || '',
      createdAt: toIso(row.created_at),
    };
  }

  async create({ id, taskId, revieweeId, reviewerId, rating, comment = '', createdAt }, tx) {
    const c = this.client(tx);
    await c.query(
      `INSERT INTO task_reviews (id, task_id, reviewee_id, reviewer_id, rating, comment, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, taskId, revieweeId, reviewerId, rating, comment, createdAt]
    );
    if (reviewerId !== revieweeId) {
      await c.query(
        `INSERT INTO reviews (id, task_id, provider_id, reviewer_id, rating, comment, created_at)
         SELECT $1, $2, t.provider_id, $3, $4, $5, $6
         FROM tasks t
         WHERE t.id = $2 AND t.requester_id = $3
         ON CONFLICT (task_id) DO NOTHING`,
        [id, taskId, reviewerId, rating, comment, createdAt]
      );
    }
    return this.findByTaskId(taskId, c);
  }

  async listByProvider(revieweeId, tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT r.*, reviewer.name AS reviewer_name, reviewee.name AS reviewee_name, t.title AS task_title
       FROM task_reviews r
       JOIN users reviewer ON reviewer.id = r.reviewer_id
       JOIN users reviewee ON reviewee.id = r.reviewee_id
       JOIN tasks t ON t.id = r.task_id
       WHERE r.reviewee_id = $1
       ORDER BY r.created_at DESC, r.id DESC`,
      [revieweeId]
    );
    return rows.map((r) => this.#map(r));
  }

  async findByTaskId(taskId, tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT r.*, reviewer.name AS reviewer_name, reviewee.name AS reviewee_name, t.title AS task_title
       FROM task_reviews r
       JOIN users reviewer ON reviewer.id = r.reviewer_id
       JOIN users reviewee ON reviewee.id = r.reviewee_id
       JOIN tasks t ON t.id = r.task_id
       WHERE r.task_id = $1
       ORDER BY r.created_at ASC`,
      [taskId]
    );
    return rows.map((row) => this.#map(row));
  }

  async getRating(revieweeId, tx) {
    const c = this.client(tx);
    const row = await c.one(
      'SELECT COUNT(*) AS count, AVG(rating) AS average FROM task_reviews WHERE reviewee_id = $1',
      [revieweeId]
    );
    const count = Number(row?.count || 0);
    if (!count) return { average: 0, count: 0 };
    return {
      average: Math.round(Number(row.average) * 10) / 10,
      count,
    };
  }
}
