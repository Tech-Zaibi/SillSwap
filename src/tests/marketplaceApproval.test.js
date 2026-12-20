import { MarketplaceService } from '../../server/services/MarketplaceService.js';
import { ValidationError } from '../../server/domain/errors.js';

const listing = {
  id: 'listing-request',
  listing_type: 'REQUEST',
  owner_id: 'requester-1',
  title: 'Help with a React project',
  price_tokens: 6,
  effort_tier: 2,
  status: 'Active',
};
const owner = { id: 'requester-1', fullName: 'Requester', can: () => true };
const applicant = { id: 'provider-1', fullName: 'Provider', can: () => true };

function createHarness({ existingApplication = null } = {}) {
  const statements = [];
  const notifications = [];
  const writes = [];
  const application = {
    id: 'application-1',
    listing_id: listing.id,
    applicant_id: applicant.id,
    message: 'I can help build and test this React feature.',
    status: 'Pending',
  };
  const contract = { id: 'contract-1', listing_id: listing.id };

  const client = {
    async query(sql, params = []) {
      statements.push(sql);
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [] };
      if (sql.includes('SELECT * FROM listings WHERE id')) return { rows: [{ ...listing }] };
      if (sql.includes('SELECT id, status FROM listing_applications')) return { rows: existingApplication ? [{ ...existingApplication }] : [] };
      if (sql.includes('SELECT * FROM listing_applications WHERE id')) return { rows: [{ ...application }] };
      if (sql.includes('SELECT email_verified, suspended')) return { rows: [{ email_verified: true, suspended: false }] };
      if (sql.includes('INSERT INTO listing_applications')) {
        writes.push('application-created');
        return { rows: [{ ...application, message: params[2] }] };
      }
      if (sql.includes("UPDATE listing_applications SET status = 'Approved'")) {
        writes.push('application-approved');
        return { rows: [] };
      }
      if (sql.includes("UPDATE listing_applications SET status = 'Rejected'")) return { rows: [] };
      if (sql.includes('INSERT INTO contracts')) {
        writes.push('contract-created');
        return { rows: [{ ...contract }] };
      }
      if (sql.includes('UPDATE listings SET status')) {
        writes.push('listing-fulfilled');
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO notifications')) {
        notifications.push(params);
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO contract_messages')) return { rows: [] };
      throw new Error(`Unexpected SQL in approval test: ${sql}`);
    },
    release() {},
  };
  const pool = { async connect() { return client; } };
  const ledger = {
    async lockEscrow() { writes.push('escrow-locked'); },
  };
  const cooldowns = { async assertAllowed() {}, async record() {} };
  const service = new MarketplaceService({
    pool,
    ledger,
    cooldowns,
    aiAuditor: {},
    notifications: { async create(tx, notification) { await tx.query('INSERT INTO notifications', [notification]); } },
  });

  return { service, statements, notifications, writes, application, contract };
}

describe('Marketplace request approval workflow', () => {
  it('does not allow direct one-click acceptance of a REQUEST', async () => {
    const harness = createHarness();

    await expect(harness.service.createAndAssignContract(listing.id, applicant))
      .rejects.toBeInstanceOf(ValidationError);

    expect(harness.statements.some((sql) => sql.includes('INSERT INTO contracts'))).toBe(false);
    expect(harness.writes).not.toContain('escrow-locked');
  });

  it('stores a pending application and notifies the requester without creating a contract or locking escrow', async () => {
    const harness = createHarness();

    const result = await harness.service.applyToRequest(listing.id, applicant, 'I can help build and test this React feature.');

    expect(result).toMatchObject({ status: 'Pending', applicant_id: applicant.id, listing_id: listing.id });
    expect(harness.notifications).toHaveLength(1);
    expect(harness.notifications[0][0]).toMatchObject({
      userId: owner.id,
      title: 'New Skill Exchange application',
    });
    expect(harness.statements.some((sql) => sql.includes('INSERT INTO contracts'))).toBe(false);
    expect(harness.writes).not.toContain('escrow-locked');
  });

  it('creates the contract and locks escrow only when the requester approves', async () => {
    const harness = createHarness();

    const result = await harness.service.approveRequestApplication(listing.id, 'application-1', owner);

    expect(result.contract).toEqual(harness.contract);
    expect(harness.writes).toEqual(['application-approved', 'contract-created', 'escrow-locked', 'listing-fulfilled']);
    expect(harness.notifications[0][0]).toMatchObject({
      userId: applicant.id,
      title: 'Your application was approved',
    });
  });
});
