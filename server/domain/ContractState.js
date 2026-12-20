import { CONTRACT_STATUS } from './constants.js';
import { InvalidStateTransitionException } from './errors.js';

/**
 * State Pattern:
 * Encapsulates legal transitions for every contract lifecycle status.
 * Illegal transitions throw InvalidStateTransitionException.
 *
 * File: server/domain/ContractState.js
 */
export class ContractState {
  constructor(name, allowedNext = []) {
    this.name = name;
    this.allowedNext = allowedNext;
  }

  get isTerminal() {
    return this.allowedNext.length === 0;
  }

  canTransitionTo(nextStatus) {
    return this.allowedNext.includes(nextStatus);
  }

  assertTransitionTo(nextStatus) {
    if (!this.canTransitionTo(nextStatus)) {
      throw new InvalidStateTransitionException(this.name, nextStatus);
    }
  }
}

export class OpenState extends ContractState {
  constructor() {
    super(CONTRACT_STATUS.OPEN, [CONTRACT_STATUS.ASSIGNED, CONTRACT_STATUS.CANCELLED]);
  }
}

export class AssignedState extends ContractState {
  constructor() {
    super(CONTRACT_STATUS.ASSIGNED, [
      CONTRACT_STATUS.IN_PROGRESS,
      CONTRACT_STATUS.DISPUTED,
      CONTRACT_STATUS.CANCELLED,
      CONTRACT_STATUS.EXPIRED,
    ]);
  }
}

export class InProgressState extends ContractState {
  constructor() {
    super(CONTRACT_STATUS.IN_PROGRESS, [
      CONTRACT_STATUS.SUBMITTED,
      CONTRACT_STATUS.DISPUTED,
      CONTRACT_STATUS.CANCELLED,
      CONTRACT_STATUS.EXPIRED,
    ]);
  }
}

export class SubmittedState extends ContractState {
  constructor() {
    super(CONTRACT_STATUS.SUBMITTED, [
      CONTRACT_STATUS.COMPLETED,
      CONTRACT_STATUS.IN_PROGRESS,
      CONTRACT_STATUS.DISPUTED,
    ]);
  }
}

export class DisputedState extends ContractState {
  constructor() {
    super(CONTRACT_STATUS.DISPUTED, [CONTRACT_STATUS.COMPLETED, CONTRACT_STATUS.CANCELLED]);
  }
}

export class CompletedState extends ContractState {
  constructor() {
    super(CONTRACT_STATUS.COMPLETED, []);
  }
}

export class CancelledState extends ContractState {
  constructor() {
    super(CONTRACT_STATUS.CANCELLED, []);
  }
}

export class ExpiredState extends ContractState {
  constructor() {
    super(CONTRACT_STATUS.EXPIRED, []);
  }
}

const STATE_REGISTRY = {
  [CONTRACT_STATUS.OPEN]: new OpenState(),
  [CONTRACT_STATUS.ASSIGNED]: new AssignedState(),
  [CONTRACT_STATUS.IN_PROGRESS]: new InProgressState(),
  [CONTRACT_STATUS.SUBMITTED]: new SubmittedState(),
  [CONTRACT_STATUS.DISPUTED]: new DisputedState(),
  [CONTRACT_STATUS.COMPLETED]: new CompletedState(),
  [CONTRACT_STATUS.CANCELLED]: new CancelledState(),
  [CONTRACT_STATUS.EXPIRED]: new ExpiredState(),
};

export function getContractState(status) {
  const state = STATE_REGISTRY[status];
  if (!state) {
    throw new InvalidStateTransitionException(String(status), 'unknown', `Unknown contract state: ${status}`);
  }
  return state;
}

export function canTransitionContract(from, to) {
  return getContractState(from).canTransitionTo(to);
}

export function isTerminalContractState(status) {
  return getContractState(status).isTerminal;
}
