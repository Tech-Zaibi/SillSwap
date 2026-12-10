import { BaseRepository, toIso } from './BaseRepository.js';

export class TransactionRepository extends BaseRepository {
  #map(row) {
    return {
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      taskId: row.task_id || null,
      type: row.type,
      amount: Number(row.amount),
      note: row.note || '',
      createdAt: toIso(row.created_at),
    };
  }

  async create({ id, userId, type, amount, taskId = null, note = '', createdAt }, tx) {
    const c = this.client(tx);
    await c.query(
      'INSERT INTO transactions (id, user_id, task_id, type, amount, note, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, userId, taskId, type, amount, note, createdAt]
    );
  }

  async listByUser(userId, tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT tx.*, u.name AS user_name
       FROM transactions tx
       JOIN users u ON u.id = tx.user_id
       WHERE tx.user_id = $1
       ORDER BY tx.created_at DESC, tx.id DESC`,
      [userId]
    );
    return rows.map((r) => this.#map(r));
  }

  async summaryByUser(userId, tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT type, COALESCE(SUM(amount), 0) AS total
       FROM transactions
       WHERE user_id = $1 AND type IN ('earned', 'spent', 'bonus')
       GROUP BY type`,
      [userId]
    );
    const summary = { earned: 0, spent: 0, bonus: 0 };
    for (const r of rows) summary[r.type] = Number(r.total);
    return summary;
  }

  async listAll(tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT tx.*, u.name AS user_name
       FROM transactions tx
       JOIN users u ON u.id = tx.user_id
       ORDER BY tx.created_at DESC, tx.id DESC`
    );
    return rows.map((r) => this.#map(r));
  }
}
