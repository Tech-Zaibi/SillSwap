import { BaseRepository, toIso } from './BaseRepository.js';

export class NotificationRepository extends BaseRepository {
  #map(row) {
    return {
      id: row.id,
      userId: row.user_id,
      text: row.text,
      link: row.link,
      read: Boolean(row.is_read),
      createdAt: toIso(row.created_at),
    };
  }

  async create({ id, userId, text, link = '/notifications', createdAt }, tx) {
    const c = this.client(tx);
    await c.query(
      `INSERT INTO notifications (id, user_id, text, link, is_read, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, userId, text, link, c.bool(false), createdAt]
    );
    return { id, userId, text, link, read: false, createdAt };
  }

  async listByUser(userId, tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT * FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC`,
      [userId]
    );
    return rows.map((r) => this.#map(r));
  }

  async unreadCount(userId, tx) {
    const c = this.client(tx);
    const row = await c.one(
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = $1 AND is_read = $2',
      [userId, c.bool(false)]
    );
    return Number(row?.count || 0);
  }

  async markRead(id, userId, tx) {
    const c = this.client(tx);
    await c.query(
      'UPDATE notifications SET is_read = $1 WHERE id = $2 AND user_id = $3',
      [c.bool(true), id, userId]
    );
  }

  async markAllRead(userId, tx) {
    const c = this.client(tx);
    await c.query(
      'UPDATE notifications SET is_read = $1 WHERE user_id = $2',
      [c.bool(true), userId]
    );
  }
}
