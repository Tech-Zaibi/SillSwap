import { BaseRepository, toIso } from './BaseRepository.js';

export class MessageRepository extends BaseRepository {
  #map(row) {
    return {
      id: row.id,
      taskId: row.task_id,
      senderId: row.sender_id,
      senderName: row.sender_name,
      senderRole: row.sender_role,
      text: row.text,
      createdAt: toIso(row.created_at),
    };
  }

  async listByTask(taskId, tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT m.*, u.name AS sender_name, u.role AS sender_role
       FROM task_messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.task_id = $1
       ORDER BY m.created_at ASC, m.id ASC`,
      [taskId]
    );
    return rows.map((r) => this.#map(r));
  }

  async create({ id, taskId, senderId, text, createdAt }, tx) {
    const c = this.client(tx);
    await c.query(
      'INSERT INTO task_messages (id, task_id, sender_id, text, created_at) VALUES ($1, $2, $3, $4, $5)',
      [id, taskId, senderId, text, createdAt]
    );
    const row = await c.one(
      `SELECT m.*, u.name AS sender_name, u.role AS sender_role
       FROM task_messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.id = $1`,
      [id]
    );
    return this.#map(row);
  }
}
