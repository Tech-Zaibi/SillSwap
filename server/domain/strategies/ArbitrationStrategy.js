import { CONTRACT_STATUS } from '../constants.js';
import { ValidationError } from '../errors.js';

/**
 * Strategy Pattern: ArbitrationStrategy
 * Deterministic admin dispute outcomes: FullRelease, FullRefund, SplitEscrow (50/50).
 *
 * File: server/domain/strategies/ArbitrationStrategy.js
 */
export class ArbitrationStrategy {
  constructor(outcome, nextStatus) {
    this.outcome = outcome;
    this.nextStatus = nextStatus;
  }

  async execute(_tx, _ledger, _contract, _note) {
    throw new Error('execute() must be implemented by ArbitrationStrategy subclass.');
  }
}

export class FullReleaseStrategy extends ArbitrationStrategy {
  constructor() {
    super('FullRelease', CONTRACT_STATUS.COMPLETED);
  }

  async execute(tx, ledger, contract, note) {
    const result = await ledger.releaseEscrow(tx, {
      requesterId: contract.requester_id,
      providerId: contract.provider_id,
      totalLocked: contract.escrow_amount,
      burnFee: contract.burn_fee,
      description: `Admin FullRelease for contract ${contract.id}${note ? `: ${note}` : ''}`,
      referenceId: contract.id,
      idempotencyKeyPrefix: `dispute:${contract.id}:release`,
    });
    return { nextStatus: this.nextStatus, outcome: this.outcome, ...result };
  }
}

export class FullRefundStrategy extends ArbitrationStrategy {
  constructor() {
    super('FullRefund', CONTRACT_STATUS.CANCELLED);
  }

  async execute(tx, ledger, contract, note) {
    await ledger.refundEscrow(tx, {
      requesterId: contract.requester_id,
      amount: contract.escrow_amount,
      description: `Admin FullRefund for contract ${contract.id}${note ? `: ${note}` : ''}`,
      referenceId: contract.id,
      idempotencyKey: `dispute:${contract.id}:refund`,
    });
    return { nextStatus: this.nextStatus, outcome: this.outcome, refunded: contract.escrow_amount };
  }
}

export class SplitEscrowStrategy extends ArbitrationStrategy {
  constructor() {
    super('SplitEscrow', CONTRACT_STATUS.COMPLETED);
  }

  async execute(tx, ledger, contract, note) {
    const providerShare = Math.floor(contract.escrow_amount / 2);
    if (providerShare <= 0) {
      throw new ValidationError('Escrow amount must be at least 2 tokens for a 50/50 split.');
    }
    const result = await ledger.splitEscrow(tx, {
      requesterId: contract.requester_id,
      providerId: contract.provider_id,
      totalLocked: contract.escrow_amount,
      providerShare,
      description: `Admin SplitEscrow (50/50) for contract ${contract.id}${note ? `: ${note}` : ''}`,
      referenceId: contract.id,
      idempotencyKeyPrefix: `dispute:${contract.id}:split`,
    });
    return { nextStatus: this.nextStatus, outcome: this.outcome, ...result };
  }
}

const ARBITRATION_STRATEGIES = {
  FullRelease: new FullReleaseStrategy(),
  FullRefund: new FullRefundStrategy(),
  SplitEscrow: new SplitEscrowStrategy(),
};

export function getArbitrationStrategy(outcome) {
  const strategy = ARBITRATION_STRATEGIES[outcome];
  if (!strategy) {
    throw new ValidationError('Outcome must be FullRelease, FullRefund, or SplitEscrow.');
  }
  return strategy;
}
