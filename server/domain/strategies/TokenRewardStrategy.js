import { calculateEscrowBurnFee, PEER_REVIEW_REWARD_TOKENS } from '../constants.js';
import { CooldownActiveException, ValidationError } from '../errors.js';

/**
 * Strategy Pattern: TokenRewardStrategy
 * Encapsulates token minting and payout rules for Mock Projects,
 * Peer Reviews, and Escrow Contract completions.
 *
 * File: server/domain/strategies/TokenRewardStrategy.js
 */
export class TokenRewardStrategy {
  calculate(_context) {
    throw new Error('calculate() must be implemented by TokenRewardStrategy subclass.');
  }
}

export class MockProjectPayoutStrategy extends TokenRewardStrategy {
  constructor({ cooldownHours = 72, tokenCeiling = 50 } = {}) {
    super();
    this.cooldownHours = cooldownHours;
    this.tokenCeiling = tokenCeiling;
  }

  /**
   * Anti-farming checks:
   *  1. One-time payout per Mock Project track per user.
   *  2. 72-hour minting cooldown between payouts.
   *  3. 50-token earning ceiling.
   */
  calculate({ basePayout, alreadyPaidOut, availableTokens, lastMintAt, now = new Date() }) {
    if (alreadyPaidOut) {
      throw new ValidationError('Tokens have already been awarded for this Mock Project track.');
    }
    if (availableTokens >= this.tokenCeiling) {
      throw new ValidationError(
        `You hold ${availableTokens} tokens (ceiling: ${this.tokenCeiling}). Spend tokens before minting more from Mock Projects.`
      );
    }
    if (lastMintAt) {
      const elapsedMs = now.getTime() - new Date(lastMintAt).getTime();
      const requiredMs = this.cooldownHours * 3600 * 1000;
      if (elapsedMs < requiredMs) {
        const remainingHrs = Math.ceil((requiredMs - elapsedMs) / 3600000);
        throw new CooldownActiveException(
          `Mock Project minting cooldown active. Try again in ${remainingHrs} hour(s).`,
          new Date(new Date(lastMintAt).getTime() + requiredMs).toISOString()
        );
      }
    }
    return { payout: Number(basePayout), burnFee: 0 };
  }
}

export class PeerReviewPayoutStrategy extends TokenRewardStrategy {
  calculate() {
    return { payout: PEER_REVIEW_REWARD_TOKENS, burnFee: 0 };
  }
}

export class EscrowReleaseStrategy extends TokenRewardStrategy {
  calculate({ escrowAmount, effortTier }) {
    const burnFee = calculateEscrowBurnFee(escrowAmount, effortTier);
    return { payout: escrowAmount - burnFee, burnFee };
  }
}
