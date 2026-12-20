import { env } from '../config/env.js';
import { getPool, withTransaction } from '../db/pool.js';
import { createTrackInstance } from '../domain/MockProjectTrack.js';
import { MockProjectPayoutStrategy, PeerReviewPayoutStrategy } from '../domain/strategies/TokenRewardStrategy.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';
import { touchLearningStreak } from './GamificationService.js';
import { scheduleBackgroundTask } from '../utils/scheduleBackgroundTask.js';

/**
 * Module A: Project-Based Learning (Mock Projects)
 *  - Curated tracks across Backend, Frontend, Database, UI/UX
 *  - GitHub URL + optional in-memory PAT (never stored in PostgreSQL)
 *  - Anti-farming: 1-time payout, 72h cooldown, 50-token ceiling, >= 3 distinct commits
 *  - Peer Review Bridge (+2 Tokens) + 48h AI fallback promoter
 */
export class MockProjectService {
  constructor({ pool = null, ledger, cooldowns, aiAuditor, repoExtractor, notifications }) {
    this.pool = pool;
    this.ledger = ledger;
    this.cooldowns = cooldowns;
    this.aiAuditor = aiAuditor;
    this.repoExtractor = repoExtractor;
    this.notifications = notifications;
    this.payoutStrategy = new MockProjectPayoutStrategy({
      cooldownHours: env.mockProjectCooldownHours,
      tokenCeiling: env.mockProjectTokenCeiling,
    });
    this.reviewPayoutStrategy = new PeerReviewPayoutStrategy();
  }

  #db() {
    return this.pool || getPool();
  }

  async listProjects(userId = null) {
    const db = this.#db();
    const { rows } = await db.query(
      `SELECT mp.*, sb.code AS badge_code, sb.name AS badge_name, sb.icon AS badge_icon
       FROM mock_projects mp
       LEFT JOIN skill_badges sb ON sb.id = mp.badge_id
       ORDER BY mp.difficulty ASC, mp.title ASC`
    );

    if (!userId) return rows;
    const { rows: enr } = await db.query(
      `SELECT * FROM project_enrollments WHERE user_id = $1`,
      [userId]
    );
    const byProj = new Map(enr.map((e) => [e.project_id, e]));
    return rows.map((p) => ({ ...p, enrollment: byProj.get(p.id) || null }));
  }

  async getProjectWorkspace(projectId, userId = null) {
    const db = this.#db();
    const { rows } = await db.query(
      `SELECT mp.*, sb.code AS badge_code, sb.name AS badge_name, sb.icon AS badge_icon
       FROM mock_projects mp
       LEFT JOIN skill_badges sb ON sb.id = mp.badge_id
       WHERE mp.id = $1`,
      [projectId]
    );
    const project = rows[0];
    if (!project) throw new NotFoundError('Mock Project not found.');

    let enrollment = null;
    let submissions = [];
    if (userId) {
      const enrRes = await db.query(
        'SELECT * FROM project_enrollments WHERE user_id = $1 AND project_id = $2',
        [userId, projectId]
      );
      enrollment = enrRes.rows[0] || null;
      const subRes = await db.query(
        `SELECT ps.*, aa.id AS audit_id, aa.status AS audit_status, aa.score AS audit_score, aa.result AS audit_result, aa.error_message AS audit_error
         FROM project_submissions ps
         LEFT JOIN LATERAL (
           SELECT * FROM ai_audits WHERE target_type = 'SUBMISSION' AND target_id = ps.id::text ORDER BY created_at DESC LIMIT 1
         ) aa ON TRUE
         WHERE ps.user_id = $1 AND ps.project_id = $2
         ORDER BY ps.submitted_at DESC`,
        [userId, projectId]
      );
      submissions = subRes.rows;
    }

    const peerQueueRes = await db.query(
      `SELECT ps.id, ps.project_id, ps.repo_url, ps.screenshot_urls, ps.design_rationale, ps.reflection_answers,
              ps.commit_count, ps.distinct_commit_days, ps.status, ps.peer_review_deadline, ps.submitted_at,
              u.full_name AS author_name, u.enrollment_id AS author_enrollment, u.batch AS author_batch,
              mp.title AS project_title, mp.rubric
       FROM project_submissions ps
       JOIN users u ON u.id = ps.user_id
       JOIN mock_projects mp ON mp.id = ps.project_id
       WHERE ps.project_id = $1 AND ps.status = 'Awaiting_Peer_Review'
         ${userId ? 'AND ps.user_id <> $2' : ''}
       ORDER BY ps.peer_review_deadline ASC`,
      userId ? [projectId, userId] : [projectId]
    );

    return { project, enrollment, submissions, peerReviewQueue: peerQueueRes.rows };
  }

  async enroll(projectId, user) {
    if (!user.can('enroll')) throw new ForbiddenError('Verify your student email before enrolling.');
    const db = this.#db();
    const { rows: proj } = await db.query('SELECT id FROM mock_projects WHERE id = $1', [projectId]);
    if (!proj[0]) throw new NotFoundError('Mock Project not found.');

    const { rows } = await db.query(
      `INSERT INTO project_enrollments (user_id, project_id, status)
       VALUES ($1, $2, 'Enrolled')
       ON CONFLICT (user_id, project_id) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING *`,
      [user.id, projectId]
    );
    return rows[0];
  }

  async updateMilestones(projectId, userId, completedMilestones) {
    if (!Array.isArray(completedMilestones)) {
      throw new ValidationError('completedMilestones must be an array.');
    }
    const { rows } = await this.#db().query(
      `UPDATE project_enrollments
       SET completed_milestones = $1
       WHERE user_id = $2 AND project_id = $3
       RETURNING *`,
      [JSON.stringify(completedMilestones), userId, projectId]
    );
    if (!rows[0]) throw new NotFoundError('Enroll in this Mock Project first.');
    return rows[0];
  }

  /**
   * Async non-blocking submission flow:
   *  - Validates polymorphically via CodingProject / DesignProject / DatabaseProject
   *  - Checks anti-farming payout eligibility before creating Pending_AI_Audit record
   *  - Returns immediately (HTTP 202 Accepted); background worker runs GitHub + AI audit
   *  - Optional githubPat stays strictly in memory for this worker call and is NEVER persisted
   */
  async submitProject(projectId, user, payload) {
    if (!user.can('enroll')) throw new ForbiddenError('Verify your student email before submitting.');
    const db = this.#db();

    const { rows: projRows } = await db.query('SELECT * FROM mock_projects WHERE id = $1', [projectId]);
    if (!projRows[0]) throw new NotFoundError('Mock Project not found.');
    const project = projRows[0];

    const track = createTrackInstance(project);
    track.validateSubmission(payload);

    const { rows: enrRows } = await db.query(
      `SELECT * FROM project_enrollments WHERE user_id = $1 AND project_id = $2`,
      [user.id, projectId]
    );
    const enrollment = enrRows[0];
    if (!enrollment) throw new ValidationError('Enroll in this Mock Project before submitting.');

    // Anti-farming eligibility check (1-time payout, 72h cooldown, 50-token ceiling)
    this.payoutStrategy.calculate({
      basePayout: project.token_payout,
      alreadyPaidOut: enrollment.paid_out,
      availableTokens: user.wallet.available,
      lastMintAt: user.lastMintAt,
    });

    // Never persist githubPat! Hold strictly in local variable for async worker.
    const transientPat = payload.githubPat ? String(payload.githubPat).trim() : null;

    const submission = await withTransaction(async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO project_submissions
          (enrollment_id, user_id, project_id, repo_url, screenshot_urls, design_rationale, reflection_answers, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'Pending_AI_Audit')
         RETURNING *`,
        [
          enrollment.id,
          user.id,
          projectId,
          payload.repoUrl?.trim() || null,
          JSON.stringify(payload.screenshotUrls || []),
          payload.designRationale?.trim() || null,
          JSON.stringify(payload.reflectionAnswers || []),
        ]
      );
      await tx.query(`UPDATE project_enrollments SET status = 'Submitted' WHERE id = $1`, [enrollment.id]);
      return rows[0];
    }, db);

    const audit = await this.aiAuditor.createPendingAudit({
      auditType: 'SUBMISSION_PRE_AUDIT',
      targetType: 'SUBMISSION',
      targetId: submission.id,
      inputSummary: { trackType: track.trackType, repoUrl: submission.repo_url },
    });

    // Async background worker (non-blocking 202 response)
    scheduleBackgroundTask('Project submission pre-audit', async () => {
      let commitCount = 0;
      let distinctCommitDays = 0;
      let repoContext = '';

      if (track.trackType !== 'DESIGN' && submission.repo_url) {
        const extracted = await this.repoExtractor.extract(submission.repo_url, { pat: transientPat });
        commitCount = extracted.commitCount;
        distinctCommitDays = extracted.distinctCommitDays;
        repoContext = extracted.contextText;
        await db.query(
          `UPDATE project_submissions SET commit_count = $1, distinct_commit_days = $2 WHERE id = $3`,
          [commitCount, distinctCommitDays, submission.id]
        );
      }

      const context = track.buildAuditPromptContext({
        repoUrl: submission.repo_url,
        screenshotUrls: submission.screenshot_urls,
        designRationale: submission.design_rationale,
        reflectionAnswers: submission.reflection_answers,
        commitCount,
        distinctCommitDays,
        repoContext,
      });
      await this.aiAuditor.runSubmissionPreAudit(audit.id, submission.id, context);
    });

    return { submission, auditId: audit.id };
  }

  async #awardSubmission(tx, submissionId, finalStatus) {
    const { rows } = await tx.query(
      `SELECT ps.*, mp.token_payout, mp.title AS project_title, mp.badge_id, pe.paid_out
       FROM project_submissions ps
       JOIN mock_projects mp ON mp.id = ps.project_id
       JOIN project_enrollments pe ON pe.id = ps.enrollment_id
       WHERE ps.id = $1
       FOR UPDATE OF ps, pe`,
      [submissionId]
    );
    const sub = rows[0];
    if (!sub) throw new NotFoundError('Submission not found.');
    if (sub.paid_out) return sub;

    const { rows: userRows } = await tx.query(
      `SELECT available_tokens, last_mint_at FROM users WHERE id = $1 FOR UPDATE`,
      [sub.user_id]
    );
    const { payout } = this.payoutStrategy.calculate({
      basePayout: sub.token_payout,
      alreadyPaidOut: sub.paid_out,
      availableTokens: userRows[0].available_tokens,
      lastMintAt: userRows[0].last_mint_at,
    });

    await this.ledger.mintProjectTokens(tx, {
      userId: sub.user_id,
      amount: payout,
      description: `Completed Mock Project: ${sub.project_title}`,
      referenceId: sub.project_id,
      idempotencyKey: `mint-project:${sub.enrollment_id}`,
    });

    await tx.query(
      `UPDATE project_submissions SET status = $1, tokens_awarded = $2, reviewed_at = NOW() WHERE id = $3`,
      [finalStatus, payout, submissionId]
    );
    await tx.query(
      `UPDATE project_enrollments SET status = 'Completed', paid_out = TRUE, completed_at = NOW() WHERE id = $1`,
      [sub.enrollment_id]
    );
    await touchLearningStreak(tx, sub.user_id);

    if (sub.badge_id) {
      await tx.query(
        `INSERT INTO user_badges (user_id, badge_id, source_submission_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, badge_id) DO NOTHING`,
        [sub.user_id, sub.badge_id, submissionId]
      );
    }

    await this.notifications.create(tx, {
      userId: sub.user_id,
      title: 'Mock Project Verified!',
      body: `You earned ${payout} Skill Tokens and a verified badge for "${sub.project_title}".`,
      link: `/projects/${sub.project_id}`,
    });
    return { ...sub, status: finalStatus, tokens_awarded: payout };
  }

  async submitPeerReview(submissionId, reviewer, { rubricScores = {}, comment = '', decision = 'Approve' }) {
    if (!reviewer.can('review')) throw new ForbiddenError('Verify your student email before peer reviewing.');
    if (!comment || comment.trim().length < 20) {
      throw new ValidationError('Provide constructive feedback (20+ characters).', { comment: 'Minimum 20 characters.' });
    }
    if (!['Approve', 'RequestChanges'].includes(decision)) {
      throw new ValidationError('Decision must be Approve or RequestChanges.');
    }

    const db = this.#db();
    let review;
    let subAuthorId;
    let preAuditScore = null;

    await withTransaction(async (tx) => {
      const { rows: subRows } = await tx.query(
        `SELECT * FROM project_submissions WHERE id = $1 FOR UPDATE`,
        [submissionId]
      );
      const sub = subRows[0];
      if (!sub) throw new NotFoundError('Submission not found.');
      if (sub.user_id === reviewer.id) throw new ForbiddenError('You cannot review your own submission.');
      if (sub.status !== 'Awaiting_Peer_Review') {
        throw new ValidationError('This submission is not open for peer review.');
      }
      subAuthorId = sub.user_id;

      // 30-day pairwise anti-collusion cooldown
      await this.cooldowns.assertAllowed(tx, reviewer.id, sub.user_id, 'PEER_REVIEW');

      const { rows: revRows } = await tx.query(
        `INSERT INTO peer_reviews (submission_id, reviewer_id, rubric_scores, comment, decision, authenticity_status, reward_paid)
         VALUES ($1, $2, $3, $4, $5, 'Pending_AI_Audit', TRUE)
         RETURNING *`,
        [submissionId, reviewer.id, JSON.stringify(rubricScores), comment.trim(), decision]
      );
      review = revRows[0];

      const { payout } = this.reviewPayoutStrategy.calculate();
      await this.ledger.rewardPeerReview(tx, {
        userId: reviewer.id,
        amount: payout,
        description: `Peer review reward for submission ${submissionId}`,
        referenceId: review.id,
        idempotencyKey: `peer-review-reward:${review.id}`,
      });
      await touchLearningStreak(tx, reviewer.id);
      await this.cooldowns.record(tx, reviewer.id, sub.user_id, 'PEER_REVIEW', review.id);

      const pa = await tx.query(
        `SELECT score FROM ai_audits WHERE target_type = 'SUBMISSION' AND target_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [submissionId]
      );
      preAuditScore = pa.rows[0]?.score ?? null;

      if (decision === 'Approve') {
        await this.#awardSubmission(tx, submissionId, 'Approved');
      } else {
        await tx.query(`UPDATE project_submissions SET status = 'AI_Rejected', reviewed_at = NOW() WHERE id = $1`, [submissionId]);
      }
    }, db);

    const audit = await this.aiAuditor.createPendingAudit({
      auditType: 'PEER_REVIEW_CHECK',
      targetType: 'PEER_REVIEW',
      targetId: review.id,
      inputSummary: { submissionId, decision, preAuditScore },
    });

    scheduleBackgroundTask('Peer review authenticity check', async () => {
      await this.aiAuditor.runPeerReviewCheck(audit.id, review.id, {
        comment: review.comment,
        decision,
        preAuditScore,
        rubricScores,
      });
    });

    return { review, auditId: audit.id, authorId: subAuthorId };
  }

  /**
   * 48-hour AI Fallback Promoter:
   * Automatically promotes unclaimed Awaiting_Peer_Review submissions past
   * peer_review_deadline to Verified_By_AI_Fallback and awards tokens + badge.
   */
  async promoteExpiredPeerReviews() {
    const db = this.#db();
    const { rows } = await db.query(
      `SELECT id FROM project_submissions
       WHERE status = 'Awaiting_Peer_Review' AND peer_review_deadline IS NOT NULL AND peer_review_deadline < NOW()`
    );
    const promoted = [];
    for (const r of rows) {
      try {
        const res = await withTransaction((tx) => this.#awardSubmission(tx, r.id, 'Verified_By_AI_Fallback'), db);
        promoted.push(res.id);
      } catch (err) {
        console.error('[48h AI Fallback]', r.id, err.message);
      }
    }
    return promoted;
  }

  async adminApproveSubmission(submissionId) {
    return withTransaction((tx) => this.#awardSubmission(tx, submissionId, 'Approved'), this.#db());
  }
}
