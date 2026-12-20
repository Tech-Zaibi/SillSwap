import { TOKEN_SINKS } from '../constants.js';

/**
 * Command Pattern: TokenSpendCommand
 * Routes every token spend (escrow lock & gamified sinks) through a unified
 * transactional command executed against EscrowLedgerService.
 *
 * File: server/domain/commands/TokenSpendCommand.js
 */
export class TokenSpendCommand {
  constructor({ userId, amount, description }) {
    this.userId = userId;
    this.amount = amount;
    this.description = description;
  }

  async execute(_tx, _ledger) {
    throw new Error('execute() must be implemented by TokenSpendCommand subclass.');
  }
}

export class EscrowContractCommand extends TokenSpendCommand {
  constructor({ userId, amount, contractId, description, idempotencyKey }) {
    super({ userId, amount, description });
    this.contractId = contractId;
    this.idempotencyKey = idempotencyKey;
  }

  async execute(tx, ledger) {
    return ledger.lockEscrow(tx, {
      userId: this.userId,
      amount: this.amount,
      referenceId: this.contractId,
      description: this.description || `Escrow locked for contract ${this.contractId}`,
      idempotencyKey: this.idempotencyKey,
    });
  }
}

export class UrgentFlareCommand extends TokenSpendCommand {
  constructor({ userId, listingId, idempotencyKey }) {
    super({
      userId,
      amount: TOKEN_SINKS.URGENT_FLARE.cost,
      description: `Urgent Bounty Flare (12h pin) for listing ${listingId}`,
    });
    this.listingId = listingId;
    this.idempotencyKey = idempotencyKey;
  }

  async execute(tx, ledger) {
    const entry = await ledger.burnTokens(tx, {
      userId: this.userId,
      amount: this.amount,
      entryType: TOKEN_SINKS.URGENT_FLARE.entryType,
      referenceType: 'LISTING',
      referenceId: this.listingId,
      description: this.description,
      idempotencyKey: this.idempotencyKey,
    });
    const expiresAt = new Date(Date.now() + TOKEN_SINKS.URGENT_FLARE.hours * 3600 * 1000);
    await tx.query('UPDATE listings SET urgent_until = $1 WHERE id = $2', [expiresAt, this.listingId]);
    await tx.query(
      `INSERT INTO gamification_unlocks (user_id, unlock_type, target_id, tokens_burned, expires_at)
       VALUES ($1, 'URGENT_FLARE', $2, $3, $4)`,
      [this.userId, this.listingId, this.amount, expiresAt]
    );
    return { entry, expiresAt };
  }
}

export class OfferBoostCommand extends TokenSpendCommand {
  constructor({ userId, listingId, idempotencyKey }) {
    super({
      userId,
      amount: TOKEN_SINKS.OFFER_BOOST.cost,
      description: `Featured Offer Boost (48h) for listing ${listingId}`,
    });
    this.listingId = listingId;
    this.idempotencyKey = idempotencyKey;
  }

  async execute(tx, ledger) {
    const entry = await ledger.burnTokens(tx, {
      userId: this.userId,
      amount: this.amount,
      entryType: TOKEN_SINKS.OFFER_BOOST.entryType,
      referenceType: 'LISTING',
      referenceId: this.listingId,
      description: this.description,
      idempotencyKey: this.idempotencyKey,
    });
    const expiresAt = new Date(Date.now() + TOKEN_SINKS.OFFER_BOOST.hours * 3600 * 1000);
    await tx.query('UPDATE listings SET featured_until = $1 WHERE id = $2', [expiresAt, this.listingId]);
    await tx.query(
      `INSERT INTO gamification_unlocks (user_id, unlock_type, target_id, tokens_burned, expires_at)
       VALUES ($1, 'OFFER_BOOST', $2, $3, $4)`,
      [this.userId, this.listingId, this.amount, expiresAt]
    );
    return { entry, expiresAt };
  }
}

export class StreakShieldCommand extends TokenSpendCommand {
  constructor({ userId, idempotencyKey }) {
    super({
      userId,
      amount: TOKEN_SINKS.STREAK_SHIELD.cost,
      description: 'Weekly Streak Freeze Shield purchased',
    });
    this.idempotencyKey = idempotencyKey;
  }

  async execute(tx, ledger) {
    const entry = await ledger.burnTokens(tx, {
      userId: this.userId,
      amount: this.amount,
      entryType: TOKEN_SINKS.STREAK_SHIELD.entryType,
      referenceType: 'STREAK',
      referenceId: this.userId,
      description: this.description,
      idempotencyKey: this.idempotencyKey,
    });
    await tx.query(
      `INSERT INTO user_streaks (user_id, current_streak, longest_streak, shield_count)
       VALUES ($1, 0, 0, 1)
       ON CONFLICT (user_id) DO UPDATE SET shield_count = user_streaks.shield_count + 1, updated_at = NOW()`,
      [this.userId]
    );
    await tx.query(
      `INSERT INTO gamification_unlocks (user_id, unlock_type, target_id, tokens_burned)
       VALUES ($1, 'STREAK_SHIELD', $2, $3)`,
      [this.userId, this.userId, this.amount]
    );
    return { entry };
  }
}

export class ShowcaseUnlockCommand extends TokenSpendCommand {
  constructor({ userId, idempotencyKey }) {
    super({
      userId,
      amount: TOKEN_SINKS.SHOWCASE_UNLOCK.cost,
      description: 'Unlocked Featured Portfolio Showcase on profile',
    });
    this.idempotencyKey = idempotencyKey;
  }

  async execute(tx, ledger) {
    const entry = await ledger.burnTokens(tx, {
      userId: this.userId,
      amount: this.amount,
      entryType: TOKEN_SINKS.SHOWCASE_UNLOCK.entryType,
      referenceType: 'USER',
      referenceId: this.userId,
      description: this.description,
      idempotencyKey: this.idempotencyKey,
    });
    await tx.query('UPDATE users SET showcase_unlocked = TRUE WHERE id = $1', [this.userId]);
    await tx.query(
      `INSERT INTO gamification_unlocks (user_id, unlock_type, target_id, tokens_burned)
       VALUES ($1, 'SHOWCASE_UNLOCK', $2, $3)`,
      [this.userId, this.userId, this.amount]
    );
    return { entry };
  }
}
