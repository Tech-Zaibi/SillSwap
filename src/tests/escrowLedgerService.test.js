import { EscrowLedgerService } from '../../server/services/EscrowLedgerService.js';

function createTransaction() {
  const users = new Map([
    ['a-requester', { id: 'a-requester', available_tokens: 4, locked_tokens: 10, last_mint_at: null }],
    ['b-provider', { id: 'b-provider', available_tokens: 3, locked_tokens: 0, last_mint_at: null }],
  ]);
  const entries = [];

  return {
    users,
    entries,
    async query(sql, params = []) {
      if (sql.includes('SELECT * FROM ledger_entries WHERE idempotency_key')) {
        return { rows: entries.filter((entry) => entry.idempotency_key === params[0]) };
      }
      if (sql.includes('SELECT id, available_tokens, locked_tokens, last_mint_at')) {
        const user = users.get(params[0]);
        return { rows: user ? [{ ...user }] : [] };
      }
      if (sql.startsWith('UPDATE users SET locked_tokens = $1 WHERE id = $2')) {
        users.get(params[1]).locked_tokens = params[0];
        return { rows: [] };
      }
      if (sql.startsWith('UPDATE users SET available_tokens = $1 WHERE id = $2')) {
        users.get(params[1]).available_tokens = params[0];
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO ledger_entries')) {
        const [userId, entryType, amount, balanceAfter, lockedAfter, referenceType, referenceId, description, idempotencyKey] = params;
        const entry = { user_id: userId, entry_type: entryType, amount, balance_after: balanceAfter, locked_after: lockedAfter, reference_type: referenceType, reference_id: referenceId, description, idempotency_key: idempotencyKey };
        entries.push(entry);
        return { rows: [entry] };
      }
      throw new Error(`Unexpected SQL in ledger test: ${sql}`);
    },
  };
}

describe('EscrowLedgerService', () => {
  it('records the requester’s true final locked balance when escrow is released', async () => {
    const tx = createTransaction();
    const ledger = new EscrowLedgerService();

    await ledger.releaseEscrow(tx, {
      requesterId: 'a-requester',
      providerId: 'b-provider',
      totalLocked: 10,
      burnFee: 1,
      description: 'Contract completed',
      referenceId: 'contract-1',
      idempotencyKeyPrefix: 'contract-complete:contract-1',
    });

    expect(tx.users.get('a-requester')).toMatchObject({ available_tokens: 4, locked_tokens: 0 });
    expect(tx.users.get('b-provider')).toMatchObject({ available_tokens: 12, locked_tokens: 0 });
    expect(tx.entries).toMatchObject([
      { entry_type: 'BURN', amount: -1, balance_after: 4, locked_after: 0 },
      { entry_type: 'RELEASE', amount: 9, balance_after: 12, locked_after: 0 },
    ]);
  });

  it('does not release escrow twice when completion is retried', async () => {
    const tx = createTransaction();
    const ledger = new EscrowLedgerService();
    const completion = {
      requesterId: 'a-requester',
      providerId: 'b-provider',
      totalLocked: 10,
      burnFee: 1,
      description: 'Contract completed',
      referenceId: 'contract-1',
      idempotencyKeyPrefix: 'contract-complete:contract-1',
    };

    await ledger.releaseEscrow(tx, completion);
    const retry = await ledger.releaseEscrow(tx, completion);

    expect(retry).toMatchObject({ payout: 9, burnFee: 1, idempotent: true });
    expect(tx.users.get('b-provider').available_tokens).toBe(12);
    expect(tx.entries).toHaveLength(2);
  });
});