import { InsufficientTokensException, NotFoundError, ValidationError } from '../domain/errors.js';
import { getPool, withTransaction } from '../db/pool.js';

const BURN_TYPES = new Set(['BURN', 'FLARE_BURN', 'BOOST_BURN', 'SHIELD_BURN', 'SHOWCASE_BURN']);

function assertPositiveInt(amount, label = 'Token amount') {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new ValidationError(`${label} must be a positive whole number.`);
  }
}

/**
 * Single authoritative transactional double-entry Skill Token ledger.
 * Every balance mutation MUST go through this service using PostgreSQL
 * row-level locking (SELECT ... FOR UPDATE) to prevent double-spending
 * and negative balances under concurrent load.
 */
export class EscrowLedgerService {
  constructor(pool = null) {
    this.pool = pool;
  }

  #db() {
    return this.pool || getPool();
  }

  async #lockUser(tx, userId) {
    const { rows } = await tx.query(
      `SELECT id, available_tokens, locked_tokens, last_mint_at
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [userId]
    );
    if (!rows[0]) throw new NotFoundError('User wallet not found.');
    return rows[0];
  }

  async #lockTwoUsers(tx, idA, idB) {
    const [firstId, secondId] = [idA, idB].sort();
    const first = await this.#lockUser(tx, firstId);
    const second = secondId === firstId ? first : await this.#lockUser(tx, secondId);
    return idA === firstId ? [first, second] : [second, first];
  }

  async #writeEntry(tx, {
    userId,
    entryType,
    amount,
    balanceAfter,
    lockedAfter,
    referenceType = null,
    referenceId = null,
    description,
    idempotencyKey = null,
  }) {
    const { rows } = await tx.query(
      `INSERT INTO ledger_entries
        (user_id, entry_type, amount, balance_after, locked_after, reference_type, reference_id, description, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [userId, entryType, amount, balanceAfter, lockedAfter, referenceType, referenceId ? String(referenceId) : null, description, idempotencyKey]
    );
    return rows[0];
  }

  async #checkIdempotency(tx, key) {
    if (!key) return null;
    const { rows } = await tx.query('SELECT * FROM ledger_entries WHERE idempotency_key = $1', [key]);
    return rows[0] || null;
  }

  async grantTokens(tx, { userId, amount, description, referenceType = 'SIGNUP', referenceId = null, idempotencyKey = null }) {
    assertPositiveInt(amount);
    const dup = await this.#checkIdempotency(tx, idempotencyKey);
    if (dup) return dup;

    const u = await this.#lockUser(tx, userId);
    const nextAvail = u.available_tokens + amount;
    await tx.query('UPDATE users SET available_tokens = $1 WHERE id = $2', [nextAvail, userId]);
    return this.#writeEntry(tx, {
      userId,
      entryType: 'GRANT',
      amount,
      balanceAfter: nextAvail,
      lockedAfter: u.locked_tokens,
      referenceType,
      referenceId,
      description,
      idempotencyKey,
    });
  }

  async mintProjectTokens(tx, { userId, amount, description, referenceId = null, idempotencyKey = null }) {
    assertPositiveInt(amount);
    const dup = await this.#checkIdempotency(tx, idempotencyKey);
    if (dup) return dup;

    const u = await this.#lockUser(tx, userId);
    const nextAvail = u.available_tokens + amount;
    await tx.query('UPDATE users SET available_tokens = $1, last_mint_at = NOW() WHERE id = $2', [nextAvail, userId]);
    return this.#writeEntry(tx, {
      userId,
      entryType: 'MINT_PROJECT',
      amount,
      balanceAfter: nextAvail,
      lockedAfter: u.locked_tokens,
      referenceType: 'MOCK_PROJECT',
      referenceId,
      description,
      idempotencyKey,
    });
  }

  async rewardPeerReview(tx, { userId, amount = 2, description, referenceId = null, idempotencyKey = null }) {
    assertPositiveInt(amount);
    const dup = await this.#checkIdempotency(tx, idempotencyKey);
    if (dup) return dup;

    const u = await this.#lockUser(tx, userId);
    const nextAvail = u.available_tokens + amount;
    await tx.query('UPDATE users SET available_tokens = $1 WHERE id = $2', [nextAvail, userId]);
    return this.#writeEntry(tx, {
      userId,
      entryType: 'REVIEW_REWARD',
      amount,
      balanceAfter: nextAvail,
      lockedAfter: u.locked_tokens,
      referenceType: 'PEER_REVIEW',
      referenceId,
      description,
      idempotencyKey,
    });
  }

  async lockEscrow(tx, { userId, amount, description, referenceId = null, idempotencyKey = null }) {
    assertPositiveInt(amount);
    const dup = await this.#checkIdempotency(tx, idempotencyKey);
    if (dup) return dup;

    const u = await this.#lockUser(tx, userId);
    if (u.available_tokens < amount) {
      throw new InsufficientTokensException(amount, u.available_tokens);
    }
    const nextAvail = u.available_tokens - amount;
    const nextLocked = u.locked_tokens + amount;
    await tx.query('UPDATE users SET available_tokens = $1, locked_tokens = $2 WHERE id = $3', [nextAvail, nextLocked, userId]);
    return this.#writeEntry(tx, {
      userId,
      entryType: 'LOCK',
      amount: -amount,
      balanceAfter: nextAvail,
      lockedAfter: nextLocked,
      referenceType: 'CONTRACT',
      referenceId,
      description,
      idempotencyKey,
    });
  }

  async releaseEscrow(tx, { requesterId, providerId, totalLocked, burnFee = 0, description, referenceId = null, idempotencyKeyPrefix = null }) {
    assertPositiveInt(totalLocked, 'Escrow amount');
    if (!Number.isInteger(burnFee) || burnFee < 0 || burnFee >= totalLocked) {
      throw new ValidationError('Invalid burn fee.');
    }
    const payout = totalLocked - burnFee;
    const releaseKey = idempotencyKeyPrefix ? `${idempotencyKeyPrefix}:release` : null;
    const dup = await this.#checkIdempotency(tx, releaseKey);
    if (dup) return { payout, burnFee, idempotent: true };

    const [reqUser, provUser] = await this.#lockTwoUsers(tx, requesterId, providerId);
    if (reqUser.locked_tokens < totalLocked) {
      throw new ValidationError('Locked escrow balance is smaller than expected.');
    }

    const reqLockedAfter = reqUser.locked_tokens - totalLocked;
    const provAvailAfter = provUser.available_tokens + payout;

    await tx.query('UPDATE users SET locked_tokens = $1 WHERE id = $2', [reqLockedAfter, requesterId]);
    await tx.query('UPDATE users SET available_tokens = $1 WHERE id = $2', [provAvailAfter, providerId]);

    if (burnFee > 0) {
      await this.#writeEntry(tx, {
        userId: requesterId,
        entryType: 'BURN',
        amount: -burnFee,
        balanceAfter: reqUser.available_tokens,
        lockedAfter: reqLockedAfter,
        referenceType: 'CONTRACT',
        referenceId,
        description: `5% escrow burn fee — ${description}`,
        idempotencyKey: idempotencyKeyPrefix ? `${idempotencyKeyPrefix}:burn` : null,
      });
    }

    await this.#writeEntry(tx, {
      userId: providerId,
      entryType: 'RELEASE',
      amount: payout,
      balanceAfter: provAvailAfter,
      lockedAfter: provUser.locked_tokens,
      referenceType: 'CONTRACT',
      referenceId,
      description,
      idempotencyKey: releaseKey,
    });

    return { payout, burnFee, idempotent: false };
  }

  async refundEscrow(tx, { requesterId, amount, description, referenceId = null, idempotencyKey = null }) {
    assertPositiveInt(amount, 'Refund amount');
    const dup = await this.#checkIdempotency(tx, idempotencyKey);
    if (dup) return dup;

    const u = await this.#lockUser(tx, requesterId);
    if (u.locked_tokens < amount) {
      throw new ValidationError('Locked escrow balance is smaller than refund amount.');
    }
    const nextAvail = u.available_tokens + amount;
    const nextLocked = u.locked_tokens - amount;
    await tx.query('UPDATE users SET available_tokens = $1, locked_tokens = $2 WHERE id = $3', [nextAvail, nextLocked, requesterId]);
    return this.#writeEntry(tx, {
      userId: requesterId,
      entryType: 'REFUND',
      amount,
      balanceAfter: nextAvail,
      lockedAfter: nextLocked,
      referenceType: 'CONTRACT',
      referenceId,
      description,
      idempotencyKey,
    });
  }

  async splitEscrow(tx, { requesterId, providerId, totalLocked, providerShare, description, referenceId = null, idempotencyKeyPrefix = null }) {
    assertPositiveInt(totalLocked, 'Escrow amount');
    if (!Number.isInteger(providerShare) || providerShare <= 0 || providerShare >= totalLocked) {
      throw new ValidationError('Split share must be between 1 and totalLocked - 1.');
    }
    const refundShare = totalLocked - providerShare;
    const releaseKey = idempotencyKeyPrefix ? `${idempotencyKeyPrefix}:split-release` : null;
    const dup = await this.#checkIdempotency(tx, releaseKey);
    if (dup) return { providerShare, refundShare, idempotent: true };

    const [reqUser, provUser] = await this.#lockTwoUsers(tx, requesterId, providerId);
    if (reqUser.locked_tokens < totalLocked) {
      throw new ValidationError('Locked escrow balance is smaller than expected.');
    }

    const reqAvailAfter = reqUser.available_tokens + refundShare;
    const reqLockedAfter = reqUser.locked_tokens - totalLocked;
    const provAvailAfter = provUser.available_tokens + providerShare;

    await tx.query('UPDATE users SET available_tokens = $1, locked_tokens = $2 WHERE id = $3', [reqAvailAfter, reqLockedAfter, requesterId]);
    await tx.query('UPDATE users SET available_tokens = $1 WHERE id = $2', [provAvailAfter, providerId]);

    await this.#writeEntry(tx, {
      userId: requesterId,
      entryType: 'REFUND',
      amount: refundShare,
      balanceAfter: reqAvailAfter,
      lockedAfter: reqLockedAfter,
      referenceType: 'DISPUTE',
      referenceId,
      description: `50/50 split refund — ${description}`,
      idempotencyKey: idempotencyKeyPrefix ? `${idempotencyKeyPrefix}:split-refund` : null,
    });
    await this.#writeEntry(tx, {
      userId: providerId,
      entryType: 'RELEASE',
      amount: providerShare,
      balanceAfter: provAvailAfter,
      lockedAfter: provUser.locked_tokens,
      referenceType: 'DISPUTE',
      referenceId,
      description: `50/50 split payout — ${description}`,
      idempotencyKey: releaseKey,
    });

    return { providerShare, refundShare, idempotent: false };
  }

  async burnTokens(tx, { userId, amount, entryType = 'BURN', description, referenceType = 'GAMIFICATION', referenceId = null, idempotencyKey = null }) {
    assertPositiveInt(amount, 'Burn amount');
    if (!BURN_TYPES.has(entryType)) {
      throw new ValidationError(`Invalid burn entry type: ${entryType}`);
    }
    const dup = await this.#checkIdempotency(tx, idempotencyKey);
    if (dup) return dup;

    const u = await this.#lockUser(tx, userId);
    if (u.available_tokens < amount) {
      throw new InsufficientTokensException(amount, u.available_tokens);
    }
    const nextAvail = u.available_tokens - amount;
    await tx.query('UPDATE users SET available_tokens = $1 WHERE id = $2', [nextAvail, userId]);
    return this.#writeEntry(tx, {
      userId,
      entryType,
      amount: -amount,
      balanceAfter: nextAvail,
      lockedAfter: u.locked_tokens,
      referenceType,
      referenceId,
      description,
      idempotencyKey,
    });
  }

  async getLedgerForUser(userId, { limit = 50, offset = 0 } = {}) {
    const { rows } = await this.#db().query(
      `SELECT id, user_id, entry_type, amount, balance_after, locked_after, reference_type, reference_id, description, created_at
       FROM ledger_entries
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    return rows;
  }

  async runInTransaction(fn) {
    return withTransaction(fn, this.#db());
  }
}
