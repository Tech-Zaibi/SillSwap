import { BaseRepository, toIso } from './BaseRepository.js';

export class UserRepository extends BaseRepository {
  async #attachSkills(rows, tx) {
    if (!rows.length) return [];
    const c = this.client(tx);
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');
    const skillRows = await c.query(
      `SELECT user_id, skill FROM user_skills WHERE user_id IN (${placeholders}) ORDER BY skill ASC`,
      ids
    );
    const skillsMap = new Map();
    for (const s of skillRows) {
      if (!skillsMap.has(s.user_id)) skillsMap.set(s.user_id, []);
      skillsMap.get(s.user_id).push(s.skill);
    }
    return rows.map((r) => ({
      id: r.id,
      role: r.role,
      name: r.name,
      email: r.email,
      passwordHash: r.password_hash,
      skills: skillsMap.get(r.id) || [],
      bio: r.bio || '',
      university: r.university || '',
      department: r.department || '',
      avatar: r.avatar ?? null,
      suspended: Boolean(r.suspended),
      emailVerified: Boolean(r.email_verified),
      verificationCode: r.verification_code || null,
      verificationExpiresAt: toIso(r.verification_expires_at),
      createdAt: toIso(r.created_at),
      available: Number(r.available ?? 0),
      locked: Number(r.locked ?? 0),
    }));
  }

  async findById(id, tx, { forUpdate = false } = {}) {
    const c = this.client(tx);
    const lockSql = forUpdate ? ' FOR UPDATE OF u, w' : '';
    const row = await c.one(
      `SELECT u.*, w.available, w.locked
       FROM users u
       JOIN wallets w ON w.user_id = u.id
       WHERE u.id = $1${lockSql}`,
      [id]
    );
    if (!row) return null;
    const [hydrated] = await this.#attachSkills([row], c);
    return hydrated;
  }

  async findByEmail(email, tx) {
    const c = this.client(tx);
    const row = await c.one(
      `SELECT u.*, w.available, w.locked
       FROM users u
       JOIN wallets w ON w.user_id = u.id
       WHERE LOWER(u.email) = LOWER($1)`,
      [email]
    );
    if (!row) return null;
    const [hydrated] = await this.#attachSkills([row], c);
    return hydrated;
  }

  async listAll(tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT u.*, w.available, w.locked
       FROM users u
       JOIN wallets w ON w.user_id = u.id
       ORDER BY u.created_at ASC, u.id ASC`
    );
    return this.#attachSkills(rows, c);
  }

  async listAdmins(tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT u.*, w.available, w.locked
       FROM users u
       JOIN wallets w ON w.user_id = u.id
       WHERE u.role = 'admin'`
    );
    return this.#attachSkills(rows, c);
  }

  async create(record, tx) {
    const c = this.client(tx);
    await c.query(
      `INSERT INTO users (id, role, name, email, password_hash, bio, university, department, avatar, suspended, email_verified, verification_code, verification_expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        record.id,
        record.role || 'user',
        record.name,
        record.email,
        record.passwordHash,
        record.bio || '',
        record.university || '',
        record.department || '',
        record.avatar ?? null,
        c.bool(record.suspended),
        c.bool(record.emailVerified),
        record.verificationCode || null,
        record.verificationExpiresAt || null,
        record.createdAt,
      ]
    );
    await c.query(
      'INSERT INTO wallets (user_id, available, locked) VALUES ($1, $2, $3)',
      [record.id, record.available ?? 0, record.locked ?? 0]
    );
    const uniqueSkills = [...new Set((record.skills || []).map((s) => s.trim()).filter(Boolean))];
    for (const skill of uniqueSkills) {
      await c.query('INSERT INTO user_skills (user_id, skill) VALUES ($1, $2)', [record.id, skill]);
    }
    return this.findById(record.id, c);
  }

  async updateProfile(userId, { name, bio, university, department, skills, avatar }, tx) {
    const c = this.client(tx);
    const sets = ['name = $1', 'bio = $2'];
    const params = [name, bio];
    const addSet = (col, val) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (university !== undefined) addSet('university', university);
    if (department !== undefined) addSet('department', department);
    if (avatar !== undefined) addSet('avatar', avatar);
    params.push(userId);
    await c.query(`UPDATE users SET ${sets.join(', ')} WHERE id = $${params.length}`, params);

    if (Array.isArray(skills)) {
      await c.query('DELETE FROM user_skills WHERE user_id = $1', [userId]);
      const uniqueSkills = [...new Set(skills.map((s) => s.trim()).filter(Boolean))];
      for (const skill of uniqueSkills) {
        await c.query('INSERT INTO user_skills (user_id, skill) VALUES ($1, $2)', [userId, skill]);
      }
    }
    return this.findById(userId, c);
  }

  async setVerificationCode(userId, code, expiresAt, tx) {
    const c = this.client(tx);
    await c.query(
      'UPDATE users SET verification_code = $1, verification_expires_at = $2 WHERE id = $3',
      [code, expiresAt, userId]
    );
  }

  async markEmailVerified(userId, tx) {
    const c = this.client(tx);
    await c.query(
      'UPDATE users SET email_verified = $1, verification_code = NULL, verification_expires_at = NULL WHERE id = $2',
      [c.bool(true), userId]
    );
  }

  async updateWallet(userId, { available, locked }, tx) {
    const c = this.client(tx);
    await c.query('UPDATE wallets SET available = $1, locked = $2 WHERE user_id = $3', [available, locked, userId]);
  }

  async setSuspended(userId, suspended, tx) {
    const c = this.client(tx);
    await c.query('UPDATE users SET suspended = $1 WHERE id = $2', [c.bool(suspended), userId]);
  }

  async getGlobalWalletTotals(tx) {
    const c = this.client(tx);
    const row = await c.one('SELECT COALESCE(SUM(available), 0) AS available, COALESCE(SUM(locked), 0) AS locked FROM wallets');
    const available = Number(row?.available || 0);
    const locked = Number(row?.locked || 0);
    return { available, locked, total: available + locked };
  }
}
