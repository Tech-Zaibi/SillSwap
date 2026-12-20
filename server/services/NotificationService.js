import { getPool } from '../db/pool.js';

export class NotificationService {
  constructor(pool = null) {
    this.pool = pool;
  }

  #db() {
    return this.pool || getPool();
  }

  async create(tx, { userId, title, body, link = '/dashboard' }) {
    const client = tx || this.#db();
    await client.query(
      `INSERT INTO notifications (user_id, title, body, link) VALUES ($1, $2, $3, $4)`,
      [userId, title, body, link]
    );
  }

  async listForUser(userId) {
    const { rows } = await this.#db().query(
      `SELECT id, user_id, title, body, link, is_read, created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId]
    );
    return rows;
  }

  async unreadCount(userId) {
    const { rows } = await this.#db().query(
      `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
      [userId]
    );
    return rows[0]?.count || 0;
  }

  async markRead(userId, id) {
    await this.#db().query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`, [id, userId]);
  }

  async markAllRead(userId) {
    await this.#db().query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1`, [userId]);
  }
}
