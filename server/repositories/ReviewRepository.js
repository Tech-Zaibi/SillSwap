import { BaseRepository, toIso } from './BaseRepository.js';

export class ReviewRepository extends BaseRepository {
  #map(row) {
    return {
      id: row.id,
      taskId: row.task_id,
      providerId: row.provider_id,
      reviewerId: row.reviewer_id,
      reviewerName: row.reviewer_name || 'User',
      taskTitle: row.task_title || '',
      rating: Number(row.rating),
      comment: row.comment || '',
      createdAt: toIso(row.created_at),
    };
  }

  async create({ id, taskId, providerId, reviewerId, rating, comment = '', createdAt }, tx) {
    const c = this.client(tx);
    await c.query(
      `INSERT INTO reviews (id, task_id, provider_id, reviewer_id, rating, comment, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, taskId, providerId, reviewerId, rating, comment, createdAt]
    );
    return this.findByTaskId(taskId, c);
  }

  async listByProvider(providerId, tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT r.*, u.name AS reviewer_name, t.title AS task_title
       FROM reviews r
       JOIN users u ON u.id = r.reviewer_id
       JOIN tasks t ON t.id = r.task_id
       WHERE r.provider_id = $1
       ORDER BY r.created_at DESC, r.id DESC`,
      [providerId]
    );
    return rows.map((r) => this.#map(r));
  }

  async findByTaskId(taskId, tx) {
    const c = this.client(tx);
    const row = await c.one(
      `SELECT r.*, u.name AS reviewer_name, t.title AS task_title
       FROM reviews r
       JOIN users u ON u.id = r.reviewer_id
       JOIN tasks t ON t.id = r.task_id
       WHERE r.task_id = $1`,
      [taskId]
    );
    return row ? this.#map(row) : null;
  }

  async getRating(providerId, tx) {
    const c = this.client(tx);
    const row = await c.one(
      'SELECT COUNT(*) AS count, AVG(rating) AS average FROM reviews WHERE provider_id = $1',
      [providerId]
    );
    const count = Number(row?.count || 0);
    if (!count) return { average: 0, count: 0 };
    return {
      average: Math.round(Number(row.average) * 10) / 10,
      count,
    };
  }
}
