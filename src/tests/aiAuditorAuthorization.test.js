import { AIAuditorService } from '../../server/services/ai/AIAuditorService.js';
import { ForbiddenError, ValidationError } from '../../server/domain/errors.js';

const student = (id) => ({ id, isAdmin: false });

function createPool({ audit, submission }) {
  const updates = [];
  const client = {
    async query(sql, params = []) {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT * FROM ai_audits WHERE id = $1 FOR UPDATE')) return { rows: [{ ...audit }] };
      if (sql.includes('SELECT id, user_id, status FROM project_submissions')) return { rows: [{ ...submission }] };
      if (sql.includes('UPDATE project_submissions SET status')) {
        updates.push({ table: 'submission', params });
        submission.status = 'Under_Manual_Review';
        return { rows: [] };
      }
      if (sql.includes('UPDATE ai_audits')) {
        updates.push({ table: 'audit', params });
        return { rows: [{ ...audit, status: 'Under_Manual_Review', contested_by: params[0], contest_reason: params[1] }] };
      }
      throw new Error(`Unexpected SQL in audit authorization test: ${sql}`);
    },
    release() {},
  };
  return {
    updates,
    async query(sql, params = []) {
      if (sql.includes('SELECT * FROM ai_audits WHERE id = $1')) return { rows: [{ ...audit }] };
      if (sql.includes('SELECT user_id AS owner_id FROM project_submissions')) {
        return { rows: [{ owner_id: submission.user_id }] };
      }
      throw new Error(`Unexpected SQL in audit read test: ${sql}`);
    },
    async connect() { return client; },
  };
}

describe('AIAuditorService authorization', () => {
  const audit = { id: 'audit-1', target_type: 'SUBMISSION', target_id: 'submission-1', status: 'Completed' };
  const submission = { id: 'submission-1', user_id: 'student-1', status: 'AI_Rejected' };

  it('allows the submission owner to read the audit', async () => {
    const service = new AIAuditorService({ pool: createPool({ audit, submission }) });

    await expect(service.getAuditById('audit-1', student('student-1'))).resolves.toMatchObject(audit);
  });

  it('blocks another authenticated student from reading the audit', async () => {
    const service = new AIAuditorService({ pool: createPool({ audit, submission }) });

    await expect(service.getAuditById('audit-1', student('student-2'))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('only lets the owner appeal an eligible rejected submission', async () => {
    const pool = createPool({ audit, submission });
    const service = new AIAuditorService({ pool });

    await expect(service.contestAudit('audit-1', student('student-2'), 'Please review this decision.'))
      .rejects.toBeInstanceOf(ForbiddenError);
    expect(pool.updates).toHaveLength(0);

    await expect(service.contestAudit('audit-1', student('student-1'), 'Please review this decision.'))
      .resolves.toMatchObject({ status: 'Under_Manual_Review', contested_by: 'student-1' });
    expect(pool.updates.map((update) => update.table)).toEqual(['submission', 'audit']);
  });

  it('does not allow appeals for submissions that are not rejected or unavailable', async () => {
    const pool = createPool({ audit, submission: { ...submission, status: 'Awaiting_Peer_Review' } });
    const service = new AIAuditorService({ pool });

    await expect(service.contestAudit('audit-1', student('student-1'), 'Please review this decision.'))
      .rejects.toBeInstanceOf(ValidationError);
    expect(pool.updates).toHaveLength(0);
  });
});