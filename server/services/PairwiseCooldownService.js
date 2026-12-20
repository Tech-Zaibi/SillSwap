import { env } from '../config/env.js';
import { CooldownActiveException, ValidationError } from '../domain/errors.js';

function orderedPair(id1, id2) {
  return String(id1) < String(id2) ? [id1, id2] : [id2, id1];
}

/**
 * Enforces the 30-day pairwise anti-collusion cooldown in PostgreSQL.
 * Prevents the same two users from reviewing each other's mock projects
 * or completing paid contracts for each other more than once every 30 days.
 */
export class PairwiseCooldownService {
  constructor(cooldownDays = env.pairwiseCooldownDays) {
    this.cooldownDays = cooldownDays;
  }

  async assertAllowed(tx, userId1, userId2, interactionType) {
    const [userA, userB] = orderedPair(userId1, userId2);
    await tx.query(
      'SELECT id FROM users WHERE id IN ($1, $2) ORDER BY id FOR UPDATE',
      [userA, userB]
    );

    if (interactionType === 'CONTRACT') {
      const { rows: activeContracts } = await tx.query(
        `SELECT id FROM contracts
         WHERE status IN ('Assigned', 'InProgress', 'Submitted', 'Disputed')
           AND ((requester_id = $1 AND provider_id = $2) OR (requester_id = $2 AND provider_id = $1))
         LIMIT 1`,
        [userA, userB]
      );
      if (activeContracts[0]) {
        throw new ValidationError('These students already have an active contract together.');
      }
    }

    const { rows } = await tx.query(
      `SELECT occurred_at
       FROM pairwise_interactions
       WHERE user_a = $1 AND user_b = $2 AND interaction_type = $3
         AND occurred_at > NOW() - ($4 || ' days')::interval
       ORDER BY occurred_at DESC
       LIMIT 1`,
      [userA, userB, interactionType, String(this.cooldownDays)]
    );
    if (rows[0]) {
      const retryAfter = new Date(new Date(rows[0].occurred_at).getTime() + this.cooldownDays * 86400000).toISOString();
      throw new CooldownActiveException(
        `30-day anti-collusion cooldown active between these two users for ${interactionType}.`,
        retryAfter
      );
    }
  }

  async record(tx, userId1, userId2, interactionType, referenceId) {
    const [userA, userB] = orderedPair(userId1, userId2);
    await tx.query(
      `INSERT INTO pairwise_interactions (user_a, user_b, interaction_type, reference_id)
       VALUES ($1, $2, $3, $4)`,
      [userA, userB, interactionType, String(referenceId)]
    );
  }
}
