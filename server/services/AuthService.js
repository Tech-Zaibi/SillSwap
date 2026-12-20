import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getPool, withTransaction } from '../db/pool.js';
import { isBahriaStudentEmail, SIGNUP_GRANT_TOKENS } from '../domain/constants.js';
import { User } from '../domain/User.js';
import { AuthenticationError, NotFoundError, ValidationError } from '../domain/errors.js';

function makeOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

export class AuthService {
  constructor({ pool = null, ledger, notifications }) {
    this.pool = pool;
    this.ledger = ledger;
    this.notifications = notifications;
  }

  #db() {
    return this.pool || getPool();
  }

  signToken(user) {
    return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  }

  async #hydrateUser(client, row) {
    if (!row) return null;
    const [badgesRes, enrollmentsRes] = await Promise.all([
      client.query(
        `SELECT sb.id, sb.code, sb.name, sb.category, sb.icon, ub.awarded_at
         FROM user_badges ub
         JOIN skill_badges sb ON sb.id = ub.badge_id
         WHERE ub.user_id = $1
         ORDER BY ub.awarded_at DESC`,
        [row.id]
      ),
      client.query(
        `SELECT id, project_id AS "projectId", status, completed_milestones AS "completedMilestones", paid_out AS "paidOut", completed_at AS "completedAt"
         FROM project_enrollments
         WHERE user_id = $1`,
        [row.id]
      ),
    ]);
    return new User({
      ...row,
      badges: badgesRes.rows,
      enrollments: enrollmentsRes.rows,
    });
  }

  async register({ fullName, email, password, enrollmentId = '', batch = '', skills = [] }) {
    const fields = {};
    if (!fullName || String(fullName).trim().length < 2) fields.fullName = 'Enter your full name.';
    const validStudentEmail = isBahriaStudentEmail(email, env.allowedEmailDomain);
    if (!validStudentEmail) {
      fields.email = `Use your verified university email (@${env.allowedEmailDomain}).`;
    } else {
      const emailEnrollmentId = email.trim().split('@')[0];
      const cleanEnrollmentId = String(enrollmentId).trim();
      if (cleanEnrollmentId.toLowerCase() !== emailEnrollmentId.toLowerCase()) {
        fields.enrollmentId = 'Enrollment ID must match the part of your university email before @.';
      }
    }
    if (!password || String(password).length < 6) fields.password = 'Use at least 6 characters.';
    if (Object.keys(fields).length) throw new ValidationError('Please fix the highlighted fields.', fields);

    const cleanEmail = email.trim().toLowerCase();
    const db = this.#db();
    const existing = await db.query('SELECT id FROM users WHERE LOWER(email) = $1', [cleanEmail]);
    if (existing.rows[0]) {
      throw new ValidationError('An account with this email already exists.', { email: 'Email already registered.' });
    }

    const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
    const otpCode = makeOtp();
    const otpExpiresAt = new Date(Date.now() + 24 * 3600 * 1000);

    let userRow;
    try {
      userRow = await withTransaction(async (tx) => {
        const { rows } = await tx.query(
          `INSERT INTO users (full_name, email, password_hash, enrollment_id, batch, skills, email_verified, otp_code, otp_expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7, $8)
           RETURNING *`,
          [fullName.trim(), cleanEmail, passwordHash, enrollmentId.trim(), batch.trim(), Array.isArray(skills) ? skills : [], otpCode, otpExpiresAt]
        );
        await tx.query(
          `INSERT INTO user_streaks (user_id, current_streak, longest_streak, shield_count) VALUES ($1, 0, 0, 0)`,
          [rows[0].id]
        );
        await this.notifications.create(tx, {
          userId: rows[0].id,
          title: 'Verify your Bahria email',
          body: `Enter your 6-digit OTP to unlock your ${SIGNUP_GRANT_TOKENS} starter Skill Tokens.`,
          link: '/dashboard',
        });
        return rows[0];
      }, db);
    } catch (err) {
      if (
        err.code === '23505' &&
        ['users_email_key', 'idx_users_email_lower_unique'].includes(err.constraint)
      ) {
        throw new ValidationError('An account with this email already exists.', { email: 'Email already registered.' });
      }
      throw err;
    }

    const user = await this.#hydrateUser(db, userRow);
    const payload = { user: user.toSelfJSON(), token: this.signToken(user) };
    if (env.devMockOtp) {
      console.log(`[DEV_MOCK_OTP] ${cleanEmail} -> ${otpCode}`);
      payload.devOtp = otpCode;
    }
    return payload;
  }

  async verifyOtp(userId, code) {
    const clean = String(code || '').trim();
    if (!clean) throw new ValidationError('Enter your 6-digit OTP code.', { code: 'OTP code is required.' });

    const db = this.#db();
    await withTransaction(async (tx) => {
      const { rows } = await tx.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const u = rows[0];
      if (!u) throw new NotFoundError('Account not found.');
      if (u.email_verified) return;
      if (!u.otp_code || u.otp_code !== clean) {
        throw new ValidationError('Incorrect OTP code.', { code: 'The OTP code does not match.' });
      }
      if (u.otp_expires_at && new Date(u.otp_expires_at) < new Date()) {
        throw new ValidationError('OTP expired. Request a new code.', { code: 'Code expired.' });
      }

      await tx.query(
        `UPDATE users SET email_verified = TRUE, otp_code = NULL, otp_expires_at = NULL WHERE id = $1`,
        [userId]
      );
      await this.ledger.grantTokens(tx, {
        userId,
        amount: SIGNUP_GRANT_TOKENS,
        description: 'Verified Bahria student starter grant',
        referenceType: 'SIGNUP',
        referenceId: userId,
        idempotencyKey: `signup-grant:${userId}`,
      });
      await this.notifications.create(tx, {
        userId,
        title: 'Welcome to SkillSwap!',
        body: `Your email is verified and ${SIGNUP_GRANT_TOKENS} Skill Tokens were added to your wallet.`,
        link: '/dashboard',
      });
    }, db);

    const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    return (await this.#hydrateUser(db, rows[0])).toSelfJSON();
  }

  async resendOtp(userId) {
    const db = this.#db();
    const otpCode = makeOtp();
    const otpExpiresAt = new Date(Date.now() + 24 * 3600 * 1000);
    const { rows } = await db.query(
      `UPDATE users SET otp_code = $1, otp_expires_at = $2 WHERE id = $3 AND email_verified = FALSE RETURNING email`,
      [otpCode, otpExpiresAt, userId]
    );
    if (!rows[0]) return { ok: true, alreadyVerified: true };
    if (env.devMockOtp) {
      console.log(`[DEV_MOCK_OTP] ${rows[0].email} -> ${otpCode}`);
      return { ok: true, devOtp: otpCode };
    }
    return { ok: true };
  }

  async login(email, password) {
    const db = this.#db();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const { rows } = await db.query('SELECT * FROM users WHERE LOWER(email) = $1', [cleanEmail]);
    const row = rows[0];
    if (!row || !(await bcrypt.compare(password || '', row.password_hash))) {
      throw new AuthenticationError('Email or password is incorrect.');
    }
    if (row.suspended) {
      throw new AuthenticationError('Your account is suspended. Contact an administrator.');
    }
    const user = await this.#hydrateUser(db, row);
    return { user: user.toSelfJSON(), token: this.signToken(user) };
  }

  async getSelfProfile(userId) {
    const db = this.#db();
    const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (!rows[0]) throw new NotFoundError('User not found.');
    const user = await this.#hydrateUser(db, rows[0]);
    const streakRes = await db.query('SELECT * FROM user_streaks WHERE user_id = $1', [userId]);
    return { ...user.toSelfJSON(), streak: streakRes.rows[0] || { current_streak: 0, longest_streak: 0, shield_count: 0 } };
  }

  async getPublicProfile(userId) {
    const db = this.#db();
    const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (!rows[0]) throw new NotFoundError('User not found.');
    const user = await this.#hydrateUser(db, rows[0]);
    const [reviewsRes, ledgerRes] = await Promise.all([
      db.query(
        `SELECT r.id, r.rating, r.comment, r.created_at, u.full_name AS reviewer_name, u.enrollment_id AS reviewer_enrollment
         FROM reviews r
         JOIN users u ON u.id = r.reviewer_id
         WHERE r.reviewee_id = $1
         ORDER BY r.created_at DESC
         LIMIT 20`,
        [userId]
      ),
      db.query(
        `SELECT entry_type, amount, description, created_at
         FROM ledger_entries
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 20`,
        [userId]
      ),
    ]);
    const avg = reviewsRes.rows.length
      ? Math.round((reviewsRes.rows.reduce((s, r) => s + r.rating, 0) / reviewsRes.rows.length) * 10) / 10
      : 0;
    return {
      ...user.toPublicJSON(),
      rating: { average: avg, count: reviewsRes.rows.length },
      reviews: reviewsRes.rows,
      publicLedger: ledgerRes.rows,
    };
  }

  async updateProfile(userId, { fullName, bio, skills, enrollmentId, batch, showcaseProjectIds }) {
    const db = this.#db();
    const { rows } = await db.query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           bio = COALESCE($2, bio),
           skills = COALESCE($3, skills),
           enrollment_id = COALESCE($4, enrollment_id),
           batch = COALESCE($5, batch),
           showcase_project_ids = COALESCE($6, showcase_project_ids)
       WHERE id = $7
       RETURNING *`,
      [
        fullName ? fullName.trim() : null,
        bio !== undefined ? String(bio).trim() : null,
        Array.isArray(skills) ? skills : null,
        enrollmentId !== undefined ? String(enrollmentId).trim() : null,
        batch !== undefined ? String(batch).trim() : null,
        Array.isArray(showcaseProjectIds) ? showcaseProjectIds : null,
        userId,
      ]
    );
    if (!rows[0]) throw new NotFoundError('User not found.');
    return (await this.#hydrateUser(db, rows[0])).toSelfJSON();
  }
}
