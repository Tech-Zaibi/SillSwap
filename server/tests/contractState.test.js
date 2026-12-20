import { CONTRACT_STATUS } from '../domain/constants.js';
import { canTransitionContract } from '../domain/ContractState.js';

describe('contract dispute transitions', () => {
  it('allows either party to dispute an assigned contract', () => {
    expect(canTransitionContract(CONTRACT_STATUS.ASSIGNED, CONTRACT_STATUS.DISPUTED)).toBe(true);
  });

  it('does not allow a dispute before a contract is assigned', () => {
    expect(canTransitionContract(CONTRACT_STATUS.OPEN, CONTRACT_STATUS.DISPUTED)).toBe(false);
  });
});
