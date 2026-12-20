import { getPool, withTransaction } from '../db/pool.js';
import { TOKEN_SINKS } from '../domain/constants.js';
import {
  OfferBoostCommand,
  ShowcaseUnlockCommand,
  StreakShieldCommand,
  UrgentFlareCommand,
} from '../domain/commands/TokenSpendCommand.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';

function isoWeekKey(date = new Date()) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export async function touchLearningStreak(tx, userId) {
  const currentWeek = isoWeekKey();
  const previousWeek = isoWeekKey(new Date(Date.now() - 7 * 86400000));
  const { rows } = await tx.query('SELECT * FROM user_streaks WHERE user_id = $1 FOR UPDATE', [userId]);
  if (!rows[0]) {
    await tx.query(
      `INSERT INTO user_streaks (user_id, current_streak, longest_streak, shield_count, last_active_week)
       VALUES ($1, 1, 1, 0, $2)
       ON CONFLICT (user_id) DO UPDATE SET
         current_streak = CASE WHEN user_streaks.last_active_week = $2 THEN user_streaks.current_streak ELSE user_streaks.current_streak + 1 END,
         longest_streak = GREATEST(user_streaks.longest_streak, CASE WHEN user_streaks.last_active_week = $2 THEN user_streaks.current_streak ELSE user_streaks.current_streak + 1 END),
         last_active_week = $2,
         updated_at = NOW()`,
      [userId, currentWeek]
    );
    return;
  }

  const row = rows[0];
  if (row.last_active_week === currentWeek) return;
  const nextStreak = row.last_active_week === previousWeek ? row.current_streak + 1 : 1;
  await tx.query(
    `UPDATE user_streaks
     SET current_streak = $1, longest_streak = GREATEST(longest_streak, $1),
         last_active_week = $2, updated_at = NOW()
     WHERE user_id = $3`,
    [nextStreak, currentWeek, userId]
  );
}

/**
 * Module E: Gamified Token Sinks
 * Executes all token-sink purchases through TokenSpendCommand + EscrowLedgerService.
 */
export class GamificationService {
  constructor({ pool = null, ledger }) {
    this.pool = pool;
    this.ledger = ledger;
  }

  #db() {
    return this.pool || getPool();
  }

  async getShopCatalog(userId) {
    const db = this.#db();
    const [streakRes, userRes, unlocksRes] = await Promise.all([
      db.query('SELECT * FROM user_streaks WHERE user_id = $1', [userId]),
      db.query('SELECT available_tokens, showcase_unlocked FROM users WHERE id = $1', [userId]),
      db.query('SELECT * FROM gamification_unlocks WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20', [userId]),
    ]);
    return {
      balance: userRes.rows[0]?.available_tokens ?? 0,
      showcaseUnlocked: Boolean(userRes.rows[0]?.showcase_unlocked),
      streak: streakRes.rows[0] || { current_streak: 0, longest_streak: 0, shield_count: 0 },
      items: [
        { code: 'STREAK_SHIELD', name: 'Weekly Streak Freeze Shield', cost: TOKEN_SINKS.STREAK_SHIELD.cost, description: 'Preserve your active learning streak if you miss a week.' },
        { code: 'URGENT_FLARE', name: 'Urgent Bounty Flare (12h)', cost: TOKEN_SINKS.URGENT_FLARE.cost, description: 'Pin a REQUEST listing with an Urgent badge for 12 hours (100% burned).' },
        { code: 'OFFER_BOOST', name: 'Featured Offer Boost (48h)', cost: TOKEN_SINKS.OFFER_BOOST.cost, description: 'Prioritize an OFFER listing at the top of the marketplace for 48 hours.' },
        { code: 'SHOWCASE_UNLOCK', name: 'Featured Portfolio Showcase', cost: TOKEN_SINKS.SHOWCASE_UNLOCK.cost, description: 'Unlock pinned portfolio projects & featured testimonials on your public profile.' },
      ],
      recentUnlocks: unlocksRes.rows,
    };
  }

  async buyStreakShield(user) {
    return withTransaction(async (tx) => {
      const cmd = new StreakShieldCommand({ userId: user.id });
      return cmd.execute(tx, this.ledger);
    }, this.#db());
  }

  async buyShowcaseUnlock(user) {
    return withTransaction(async (tx) => {
      const { rows } = await tx.query('SELECT showcase_unlocked FROM users WHERE id = $1 FOR UPDATE', [user.id]);
      if (rows[0]?.showcase_unlocked) {
        throw new ValidationError('Portfolio Showcase is already unlocked on your profile.');
      }
      const cmd = new ShowcaseUnlockCommand({ userId: user.id });
      return cmd.execute(tx, this.ledger);
    }, this.#db());
  }

  async applyUrgentFlare(user, listingId) {
    return withTransaction(async (tx) => {
      const { rows } = await tx.query('SELECT * FROM listings WHERE id = $1 FOR UPDATE', [listingId]);
      const listing = rows[0];
      if (!listing) throw new NotFoundError('Listing not found.');
      if (listing.owner_id !== user.id) throw new ForbiddenError('Only the listing owner can apply an Urgent Flare.');
      if (listing.listing_type !== 'REQUEST') throw new ValidationError('Urgent Bounty Flares apply only to REQUEST listings.');
      const cmd = new UrgentFlareCommand({ userId: user.id, listingId });
      return cmd.execute(tx, this.ledger);
    }, this.#db());
  }

  async applyOfferBoost(user, listingId) {
    return withTransaction(async (tx) => {
      const { rows } = await tx.query('SELECT * FROM listings WHERE id = $1 FOR UPDATE', [listingId]);
      const listing = rows[0];
      if (!listing) throw new NotFoundError('Listing not found.');
      if (listing.owner_id !== user.id) throw new ForbiddenError('Only the listing owner can boost this offer.');
      if (listing.listing_type !== 'OFFER') throw new ValidationError('Featured Offer Boost applies only to OFFER listings.');
      const cmd = new OfferBoostCommand({ userId: user.id, listingId });
      return cmd.execute(tx, this.ledger);
    }, this.#db());
  }

  async updateWeeklyStreaks() {
    const db = this.#db();
    const currentWeek = isoWeekKey();
    const previousWeek = isoWeekKey(new Date(Date.now() - 7 * 86400000));
    const { rows } = await db.query(
      'SELECT user_id, current_streak, shield_count, last_active_week FROM user_streaks'
    );

    for (const row of rows) {
      if (row.last_active_week === currentWeek) continue;
      if (row.last_active_week === previousWeek) continue;

      if (row.shield_count > 0) {
        await db.query(
          `UPDATE user_streaks
           SET shield_count = shield_count - 1, last_active_week = $1, updated_at = NOW()
           WHERE user_id = $2`,
          [currentWeek, row.user_id]
        );
      } else {
        await db.query(
          `UPDATE user_streaks
           SET current_streak = 0, last_active_week = $1, updated_at = NOW()
           WHERE user_id = $2`,
          [currentWeek, row.user_id]
        );
      }
    }
  }
}
