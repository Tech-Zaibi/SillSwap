import { PairwiseCooldownService } from '../../server/services/PairwiseCooldownService.js';
import { CooldownActiveException, ValidationError } from '../../server/domain/errors.js';

function createTransaction({ activeContract = false, recentInteraction = null } = {}) {
  const statements = [];
  return {
    statements,
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes('SELECT id FROM contracts')) {
        return { rows: activeContract ? [{ id: 'contract-1' }] : [] };
      }
      if (sql.includes('FROM pairwise_interactions')) {
        return { rows: recentInteraction ? [{ occurred_at: recentInteraction }] : [] };
      }
      return { rows: [] };
    },
  };
}

describe('PairwiseCooldownService', () => {
  it('locks users in stable order before checking pair history', async () => {
    const tx = createTransaction();
    const cooldowns = new PairwiseCooldownService(30);

    await cooldowns.assertAllowed(tx, 'user-z', 'user-a', 'PEER_REVIEW');

    expect(tx.statements[0]).toMatchObject({
      sql: 'SELECT id FROM users WHERE id IN ($1, $2) ORDER BY id FOR UPDATE',
      params: ['user-a', 'user-z'],
    });
  });

  it('blocks another contract while the same pair already has an active one', async () => {
    const tx = createTransaction({ activeContract: true });
    const cooldowns = new PairwiseCooldownService(30);

    await expect(cooldowns.assertAllowed(tx, 'user-a', 'user-b', 'CONTRACT'))
      .rejects.toBeInstanceOf(ValidationError);
  });

  it('continues enforcing the cooldown after a completed pair interaction', async () => {
    const tx = createTransaction({ recentInteraction: new Date().toISOString() });
    const cooldowns = new PairwiseCooldownService(30);

    await expect(cooldowns.assertAllowed(tx, 'user-a', 'user-b', 'CONTRACT'))
      .rejects.toBeInstanceOf(CooldownActiveException);
  });
});