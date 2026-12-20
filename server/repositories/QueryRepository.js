import { BaseRepository, toIso } from './BaseRepository.js';

export class QueryRepository extends BaseRepository {
  #map(row) {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      problem: row.problem,
      userId: row.user_id || null,
      status: row.status,
      createdAt: toIso(row.created_at),
      resolvedAt: toIso(row.resolved_at),
    };
  }

  async create(query, tx) {
    const c = this.client(tx);
    await c.query(
      `INSERT INTO queries (id, name, email, problem, user_id, status, created_at, resolved_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [query.id, query.name, query.email, query.problem, query.userId, query.status, query.createdAt, query.resolvedAt]
    );
    return query;
  }

  async list(tx) {
    const c = this.client(tx);
    const rows = await c.query('SELECT * FROM queries ORDER BY created_at DESC, id DESC');
    return rows.map((row) => this.#map(row));
  }

  async findById(id, tx) {
    const c = this.client(tx);
    const row = await c.one('SELECT * FROM queries WHERE id = $1', [id]);
    return row ? this.#map(row) : null;
  }

  async updateStatus(id, status, resolvedAt, tx) {
    const c = this.client(tx);
    await c.query('UPDATE queries SET status = $1, resolved_at = $2 WHERE id = $3', [status, resolvedAt, id]);
    return this.findById(id, c);
  }

  async countOpen(tx) {
    const c = this.client(tx);
    const row = await c.one("SELECT COUNT(*) AS count FROM queries WHERE status = 'Open'");
    return Number(row?.count || 0);
  }
}
