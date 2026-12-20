import { env } from '../../config/env.js';
import { getPool, withTransaction } from '../../db/pool.js';
import { EFFORT_TIERS } from '../../domain/constants.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../domain/errors.js';
import { GeminiAdapter } from './GeminiAdapter.js';
import { GroqAdapter } from './GroqAdapter.js';
import { MockAIAdapter } from './MockAIAdapter.js';

export function createAIAdapter(provider = env.aiProvider) {
  if (provider === 'gemini' && env.geminiApiKey) return new GeminiAdapter();
  if (provider === 'groq' && env.groqApiKey) return new GroqAdapter();
  return new MockAIAdapter();
}

/**
 * Asynchronous AI Auditor with 5-second circuit breaker fallback.
 * On external failure or timeout, marks records AI_UNAVAILABLE_PENDING_MANUAL_CHECK
 * so core user workflows are never blocked.
 */
export class AIAuditorService {
  constructor({ pool = null, adapter = null } = {}) {
    this.pool = pool;
    this.adapter = adapter || createAIAdapter();
  }

  #db() {
    return this.pool || getPool();
  }

  async createPendingAudit({ auditType, targetType, targetId, inputSummary = {} }) {
    const { rows } = await this.#db().query(
      `INSERT INTO ai_audits (audit_type, target_type, target_id, provider, status, input_summary)
       VALUES ($1, $2, $3, $4, 'Pending_AI_Audit', $5)
       RETURNING *`,
      [auditType, targetType, String(targetId), this.adapter.providerName, JSON.stringify(inputSummary)]
    );
    return rows[0];
  }

  async #assertAuditAccess(db, audit, actor) {
    if (actor?.isAdmin) return;

    let rows;
    if (audit.target_type === 'SUBMISSION') {
      ({ rows } = await db.query(
        'SELECT user_id AS owner_id FROM project_submissions WHERE id::text = $1',
        [audit.target_id]
      ));
      if (rows[0]?.owner_id !== actor?.id) throw new ForbiddenError('You do not have access to this AI audit.');
      return;
    }
    if (audit.target_type === 'PEER_REVIEW') {
      ({ rows } = await db.query(
        'SELECT reviewer_id AS owner_id FROM peer_reviews WHERE id::text = $1',
        [audit.target_id]
      ));
      if (rows[0]?.owner_id !== actor?.id) throw new ForbiddenError('You do not have access to this AI audit.');
      return;
    }
    if (audit.target_type === 'CONTRACT') {
      ({ rows } = await db.query(
        'SELECT requester_id, provider_id FROM contracts WHERE id::text = $1',
        [audit.target_id]
      ));
      if (rows[0]?.requester_id !== actor?.id && rows[0]?.provider_id !== actor?.id) {
        throw new ForbiddenError('You do not have access to this AI audit.');
      }
      return;
    }

    throw new ForbiddenError('You do not have access to this AI audit.');
  }

  async getAuditById(auditId, actor) {
    const db = this.#db();
    const { rows } = await db.query('SELECT * FROM ai_audits WHERE id = $1', [auditId]);
    if (!rows[0]) throw new NotFoundError('AI audit record not found.');
    await this.#assertAuditAccess(db, rows[0], actor);
    return rows[0];
  }

  async getAuditsForTarget(targetType, targetId) {
    const { rows } = await this.#db().query(
      `SELECT * FROM ai_audits WHERE target_type = $1 AND target_id = $2 ORDER BY created_at DESC`,
      [targetType, String(targetId)]
    );
    return rows;
  }

  async runSubmissionPreAudit(auditId, submissionId, context) {
    const db = this.#db();
    try {
      const result = await this.adapter.evaluateSubmission(context);
      const passed = Boolean(result?.passed);
      const score = Number(result?.score ?? (passed ? 80 : 40));

      await db.query(
        `UPDATE ai_audits
         SET status = 'Completed', result = $1, score = $2, completed_at = NOW()
         WHERE id = $3`,
        [JSON.stringify(result), score, auditId]
      );

      if (passed) {
        await db.query(
          `UPDATE project_submissions
           SET status = 'Awaiting_Peer_Review',
               peer_review_deadline = NOW() + ($1 || ' hours')::interval
           WHERE id = $2`,
          [String(env.mockProjectAiFallbackHours), submissionId]
        );
      } else {
        await db.query(
          `UPDATE project_submissions SET status = 'AI_Rejected' WHERE id = $1`,
          [submissionId]
        );
      }
    } catch (err) {
      await db.query(
        `UPDATE ai_audits
         SET status = 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK', error_message = $1, completed_at = NOW()
         WHERE id = $2`,
        [err.message, auditId]
      );
      await db.query(
        `UPDATE project_submissions SET status = 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK' WHERE id = $1`,
        [submissionId]
      );
    }
  }

  async runPeerReviewCheck(auditId, reviewId, context) {
    const db = this.#db();
    try {
      const result = await this.adapter.checkPeerReviewAuthenticity(context);
      const flagged = Boolean(result?.flagged);
      await db.query(
        `UPDATE ai_audits
         SET status = 'Completed', result = $1, score = $2, completed_at = NOW()
         WHERE id = $3`,
        [JSON.stringify(result), Number(result?.score ?? 50), auditId]
      );
      await db.query(
        `UPDATE peer_reviews SET authenticity_status = $1 WHERE id = $2`,
        [flagged ? 'Flagged' : 'Verified', reviewId]
      );
    } catch (err) {
      await db.query(
        `UPDATE ai_audits
         SET status = 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK', error_message = $1, completed_at = NOW()
         WHERE id = $2`,
        [err.message, auditId]
      );
      await db.query(
        `UPDATE peer_reviews SET authenticity_status = 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK' WHERE id = $1`,
        [reviewId]
      );
    }
  }

  async scopeTask(rawDraft) {
    if (!rawDraft || String(rawDraft).trim().length < 10) {
      throw new ValidationError('Describe your rough task idea in at least 10 characters.');
    }
    try {
      const suggestion = await this.adapter.scopeTask(String(rawDraft).trim());
      const tier = Number.isInteger(Number(suggestion?.effortTier)) && EFFORT_TIERS[Number(suggestion.effortTier)]
        ? Number(suggestion.effortTier)
        : 2;
      const { min, max } = EFFORT_TIERS[tier];
      const proposedTokens = Number(suggestion?.recommendedTokens);
      const recommendedTokens = Number.isFinite(proposedTokens)
        ? Math.min(max, Math.max(min, Math.round(proposedTokens)))
        : Math.round((min + max) / 2);
      const title = typeof suggestion?.title === 'string' && suggestion.title.trim().length >= 5
        ? suggestion.title.trim().slice(0, 160)
        : String(rawDraft).trim().slice(0, 72);
      const acceptanceCriteria = typeof suggestion?.acceptanceCriteria === 'string' && suggestion.acceptanceCriteria.trim().length >= 10
        ? suggestion.acceptanceCriteria.trim()
        : String(rawDraft).trim();

      return {
        title,
        acceptanceCriteria,
        effortTier: tier,
        recommendedTokens,
        summary: typeof suggestion?.summary === 'string' && suggestion.summary.trim()
          ? suggestion.summary.trim()
          : `Scoped to Tier ${tier} (${min}–${max} tokens).`,
        ...(suggestion?.degraded ? { degraded: true } : {}),
      };
    } catch {
      return {
        title: String(rawDraft).trim().slice(0, 72),
        acceptanceCriteria: String(rawDraft).trim(),
        effortTier: 2,
        recommendedTokens: 7,
        summary: 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK — defaulted to Tier 2 estimate.',
        degraded: true,
      };
    }
  }

  async summarizeDispute(contractId, context) {
    const audit = await this.createPendingAudit({
      auditType: 'DISPUTE_SUMMARY',
      targetType: 'CONTRACT',
      targetId: contractId,
      inputSummary: { messageCount: (context.messages || []).length },
    });
    try {
      const result = await this.adapter.summarizeDispute(context);
      await this.#db().query(
        `UPDATE ai_audits SET status = 'Completed', result = $1, completed_at = NOW() WHERE id = $2`,
        [JSON.stringify(result), audit.id]
      );
      return { ...audit, status: 'Completed', result };
    } catch (err) {
      await this.#db().query(
        `UPDATE ai_audits SET status = 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK', error_message = $1, completed_at = NOW() WHERE id = $2`,
        [err.message, audit.id]
      );
      return { ...audit, status: 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK', error_message: err.message };
    }
  }

  async contestAudit(auditId, actor, reason) {
    if (!reason || reason.trim().length < 10) {
      throw new ValidationError('Explain why you are contesting this decision (10+ characters).');
    }
    const db = this.#db();
    return withTransaction(async (tx) => {
      const { rows: auditRows } = await tx.query('SELECT * FROM ai_audits WHERE id = $1 FOR UPDATE', [auditId]);
      const audit = auditRows[0];
      if (!audit) throw new NotFoundError('AI audit record not found.');
      if (audit.target_type !== 'SUBMISSION') {
        throw new ValidationError('Only your project submission decisions can be appealed.');
      }

      const { rows: submissionRows } = await tx.query(
        'SELECT id, user_id, status FROM project_submissions WHERE id::text = $1 FOR UPDATE',
        [audit.target_id]
      );
      const submission = submissionRows[0];
      if (!submission) throw new NotFoundError('Project submission not found.');
      if (!actor?.isAdmin && submission.user_id !== actor?.id) {
        throw new ForbiddenError('You can only appeal your own project submission.');
      }
      if (!['AI_Rejected', 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK'].includes(submission.status)
        || !['Completed', 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK'].includes(audit.status)) {
        throw new ValidationError('This project decision is not available for appeal.');
      }

      await tx.query(
        `UPDATE project_submissions SET status = 'Under_Manual_Review' WHERE id = $1`,
        [submission.id]
      );
      const { rows } = await tx.query(
        `UPDATE ai_audits
         SET status = 'Under_Manual_Review', contested_by = $1, contest_reason = $2
         WHERE id = $3
         RETURNING *`,
        [actor.id, reason.trim(), auditId]
      );
      return rows[0];
    }, db);
  }
}
