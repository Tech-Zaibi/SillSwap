import { getPool } from '../db/pool.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';

export class AdminService {
  constructor(pool = null) {
    this.pool = pool;
  }

  #db() {
    return this.pool || getPool();
  }

  async getOverview(admin) {
    if (!admin.isAdmin) throw new ForbiddenError('Administrator access required.');
    const db = this.#db();
    const [statsRes, disputesRes, appealsRes, flaggedRes, usersRes, queriesRes] = await Promise.all([
      db.query(`
        SELECT
          (SELECT COUNT(*)::int FROM users WHERE role = 'USER') AS users,
          (SELECT COUNT(*)::int FROM listings WHERE status = 'Active') AS active_listings,
          (SELECT COUNT(*)::int FROM contracts WHERE status IN ('Assigned','InProgress','Submitted')) AS active_contracts,
          (SELECT COUNT(*)::int FROM disputes WHERE outcome IS NULL) AS open_disputes,
          (SELECT COUNT(*)::int FROM ai_audits WHERE status IN ('Under_Manual_Review','AI_UNAVAILABLE_PENDING_MANUAL_CHECK')) AS pending_appeals,
          (SELECT COUNT(*)::int FROM peer_reviews WHERE authenticity_status IN ('Flagged','Under_Manual_Review')) AS flagged_reviews,
          (SELECT COUNT(*)::int FROM contact_queries WHERE status = 'Open') AS open_queries,
          (SELECT COALESCE(SUM(available_tokens), 0)::int FROM users) AS tokens_available,
          (SELECT COALESCE(SUM(locked_tokens), 0)::int FROM users) AS tokens_locked
      `),
      db.query(`
        SELECT d.*, c.escrow_amount, c.burn_fee, c.provider_payout, l.title,
               req.full_name AS requester_name, prov.full_name AS provider_name,
               aa.status AS ai_status, aa.result AS ai_result
        FROM disputes d
        JOIN contracts c ON c.id = d.contract_id
        JOIN listings l ON l.id = c.listing_id
        JOIN users req ON req.id = c.requester_id
        JOIN users prov ON prov.id = c.provider_id
        LEFT JOIN ai_audits aa ON aa.id = d.ai_summary_audit_id
        WHERE d.outcome IS NULL
        ORDER BY d.created_at ASC
      `),
      db.query(`
        SELECT aa.*, ps.project_id, ps.repo_url, ps.user_id AS submission_user_id, u.full_name AS student_name
        FROM ai_audits aa
        LEFT JOIN project_submissions ps ON aa.target_type = 'SUBMISSION' AND ps.id::text = aa.target_id
        LEFT JOIN users u ON u.id = COALESCE(aa.contested_by, ps.user_id)
        WHERE aa.status IN ('Under_Manual_Review', 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK')
        ORDER BY aa.created_at ASC
      `),
      db.query(`
        SELECT pr.*, u.full_name AS reviewer_name, ps.project_id
        FROM peer_reviews pr
        JOIN users u ON u.id = pr.reviewer_id
        JOIN project_submissions ps ON ps.id = pr.submission_id
        WHERE pr.authenticity_status IN ('Flagged', 'Under_Manual_Review', 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK')
        ORDER BY pr.created_at ASC
      `),
      db.query(`
        SELECT id, role, full_name, email, enrollment_id, batch, available_tokens, locked_tokens, completion_rate, email_verified, suspended, created_at
        FROM users
        ORDER BY created_at ASC
      `),
      db.query(`SELECT * FROM contact_queries ORDER BY created_at DESC LIMIT 100`),
    ]);

    return {
      stats: statsRes.rows[0],
      disputes: disputesRes.rows,
      appeals: appealsRes.rows,
      flaggedReviews: flaggedRes.rows,
      users: usersRes.rows,
      queries: queriesRes.rows,
    };
  }

  async setContactQueryStatus(admin, queryId, status) {
    if (!admin.isAdmin) throw new ForbiddenError('Administrator access required.');
    if (!['Open', 'Resolved'].includes(status)) {
      throw new ValidationError('Query status must be Open or Resolved.');
    }
    const { rows } = await this.#db().query(
      `UPDATE contact_queries
        SET status = $1::varchar(12), resolved_at = CASE WHEN $1::varchar(12) = 'Resolved' THEN NOW() ELSE NULL END
       WHERE id = $2
       RETURNING *`,
      [status, queryId]
    );
    if (!rows[0]) throw new NotFoundError('Contact query not found.');
    return rows[0];
  }

  async setUserSuspended(admin, userId, suspended) {
    if (!admin.isAdmin) throw new ForbiddenError('Administrator access required.');
    const db = this.#db();
    const { rows } = await db.query('SELECT role FROM users WHERE id = $1', [userId]);
    if (!rows[0]) throw new NotFoundError('User not found.');
    if (rows[0].role === 'ADMIN') throw new ValidationError('Admin accounts cannot be suspended.');
    await db.query('UPDATE users SET suspended = $1 WHERE id = $2', [Boolean(suspended), userId]);
  }
}
