import { env } from '../config/env.js';
import { getPool, withTransaction } from '../db/pool.js';
import {
  ALLOWED_DEADLINE_HOURS,
  CATEGORIES,
  CONTRACT_STATUS,
  EFFORT_TIERS,
  MAX_REVISIONS,
  MOCK_VIVA_MAX_TOKENS,
  MOCK_VIVA_MIN_TOKENS,
} from '../domain/constants.js';
import { getContractState } from '../domain/ContractState.js';
import { EscrowReleaseStrategy } from '../domain/strategies/TokenRewardStrategy.js';
import { getArbitrationStrategy } from '../domain/strategies/ArbitrationStrategy.js';
import { EscrowContractCommand } from '../domain/commands/TokenSpendCommand.js';
import { ContractEventSubject, ChatAuditObserver } from '../domain/observers/ChatAuditObserver.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';
import { touchLearningStreak } from './GamificationService.js';
import { scheduleBackgroundTask } from '../utils/scheduleBackgroundTask.js';

/**
 * Module B: Peer SkillSwap Marketplace & Escrow State Machine
 *  - Dual-sided listings (REQUEST & OFFER) + Boss-Level Mock Viva Arena
 *  - Effort-anchored pricing tiers (Tier 1: 3-5, Tier 2: 6-10, Tier 3: 11-15)
 *  - Atomic escrow lock with SELECT ... FOR UPDATE via EscrowContractCommand
 *  - 5% burn fee on completion (min 1 on Tier 2+)
 *  - Deadline expiry + -10% completion-rate penalty, 48h auto-release,
 *    2 revision rounds (+24h), 2-party mutual cancellation, Admin arbitration
 *  - ChatAuditObserver writes SYSTEM_EVENT rows on every state transition
 */
export class MarketplaceService {
  constructor({ pool = null, ledger, cooldowns, aiAuditor, notifications }) {
    this.pool = pool;
    this.ledger = ledger;
    this.cooldowns = cooldowns;
    this.aiAuditor = aiAuditor;
    this.notifications = notifications;
    this.releaseStrategy = new EscrowReleaseStrategy();
    this.events = new ContractEventSubject();
    this.events.attach(new ChatAuditObserver());
  }

  #db() {
    return this.pool || getPool();
  }

  #validateListingInput({ listingType, title, description, category, acceptanceCriteria, effortTier, priceTokens, isMockViva }) {
    const fields = {};
    if (!['REQUEST', 'OFFER'].includes(listingType)) fields.listingType = 'Choose REQUEST or OFFER.';
    if (!title || title.trim().length < 5) fields.title = 'Title must be at least 5 characters.';
    if (!description || description.trim().length < 15) fields.description = 'Description must be at least 15 characters.';
    if (!CATEGORIES.includes(category)) fields.category = 'Choose a valid category.';
    if (!acceptanceCriteria || acceptanceCriteria.trim().length < 10) {
      fields.acceptanceCriteria = 'Provide clear acceptance criteria (10+ characters).';
    }
    const tierNum = Number(effortTier);
    const price = Number(priceTokens);
    const tier = EFFORT_TIERS[tierNum];
    if (!tier) fields.effortTier = 'Choose Effort Tier 1, 2, or 3.';
    if (isMockViva) {
      if (!Number.isInteger(price) || price < MOCK_VIVA_MIN_TOKENS || price > MOCK_VIVA_MAX_TOKENS) {
        fields.priceTokens = `Mock Viva Arena offers must be ${MOCK_VIVA_MIN_TOKENS}–${MOCK_VIVA_MAX_TOKENS} tokens.`;
      }
    } else if (tier && (!Number.isInteger(price) || price < tier.min || price > tier.max)) {
      fields.priceTokens = `${tier.label} requires ${tier.min}–${tier.max} tokens.`;
    }
    if (Object.keys(fields).length) throw new ValidationError('Please fix the listing fields.', fields);
  }

  async listListings({ listingType, category, search = '', status = 'Active' } = {}) {
    const params = [];
    const where = [];
    const push = (v) => {
      params.push(v);
      return `$${params.length}`;
    };
    if (status) where.push(`l.status = ${push(status)}`);
    if (listingType && ['REQUEST', 'OFFER'].includes(listingType)) where.push(`l.listing_type = ${push(listingType)}`);
    if (category && CATEGORIES.includes(category)) where.push(`l.category = ${push(category)}`);
    if (search.trim()) {
      const p = push(`%${search.trim().toLowerCase()}%`);
      where.push(`(LOWER(l.title) LIKE ${p} OR LOWER(l.description) LIKE ${p})`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { rows } = await this.#db().query(
      `SELECT l.*, u.full_name AS owner_name, u.enrollment_id AS owner_enrollment, u.batch AS owner_batch,
              u.completion_rate AS owner_completion_rate,
              (l.urgent_until IS NOT NULL AND l.urgent_until > NOW()) AS is_urgent,
              (l.featured_until IS NOT NULL AND l.featured_until > NOW()) AS is_featured
       FROM listings l
       JOIN users u ON u.id = l.owner_id
       ${whereSql}
       ORDER BY
         (l.urgent_until IS NOT NULL AND l.urgent_until > NOW()) DESC,
         (l.featured_until IS NOT NULL AND l.featured_until > NOW()) DESC,
         l.created_at DESC`,
      params
    );
    return rows;
  }

  async createListing(owner, payload) {
    if (!owner.can(payload.listingType === 'OFFER' ? 'offer' : 'request')) {
      throw new ForbiddenError('Verify your student email before creating listings.');
    }
    this.#validateListingInput(payload);
    const { rows } = await this.#db().query(
      `INSERT INTO listings (listing_type, owner_id, title, description, category, acceptance_criteria, effort_tier, price_tokens, is_mock_viva, ai_scoped)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        payload.listingType,
        owner.id,
        payload.title.trim(),
        payload.description.trim(),
        payload.category,
        payload.acceptanceCriteria.trim(),
        Number(payload.effortTier),
        Number(payload.priceTokens),
        Boolean(payload.isMockViva),
        Boolean(payload.aiScoped),
      ]
    );
    return rows[0];
  }

  async applyToRequest(listingId, applicant, message) {
    if (!applicant.can('contract')) throw new ForbiddenError('Verify your student email before applying.');
    const cleanMessage = typeof message === 'string' ? message.trim() : '';
    if (cleanMessage.length < 20 || cleanMessage.length > 1000) {
      throw new ValidationError('Explain how you can help (20–1000 characters).', {
        message: 'Your application message must be between 20 and 1000 characters.',
      });
    }

    return withTransaction(async (tx) => {
      const { rows: listingRows } = await tx.query('SELECT * FROM listings WHERE id = $1 FOR UPDATE', [listingId]);
      const listing = listingRows[0];
      if (!listing) throw new NotFoundError('Listing not found.');
      if (listing.listing_type !== 'REQUEST') throw new ValidationError('Skill Exchange applications are for REQUEST listings only.');
      if (listing.status !== 'Active') throw new ValidationError('This request is no longer active.');
      if (listing.owner_id === applicant.id) throw new ValidationError('You cannot apply to your own request.');

      const { rows: existingRows } = await tx.query(
        'SELECT id, status FROM listing_applications WHERE listing_id = $1 AND applicant_id = $2 FOR UPDATE',
        [listingId, applicant.id]
      );
      let application;
      if (existingRows[0]?.status === 'Pending' || existingRows[0]?.status === 'Approved') {
        throw new ValidationError('You have already applied to this request.');
      }
      if (existingRows[0]) {
        const { rows } = await tx.query(
          `UPDATE listing_applications SET message = $1, status = 'Pending', updated_at = NOW()
           WHERE id = $2 RETURNING *`,
          [cleanMessage, existingRows[0].id]
        );
        application = rows[0];
      } else {
        const { rows } = await tx.query(
          `INSERT INTO listing_applications (listing_id, applicant_id, message)
           VALUES ($1, $2, $3) RETURNING *`,
          [listingId, applicant.id, cleanMessage]
        );
        application = rows[0];
      }

      await this.notifications.create(tx, {
        userId: listing.owner_id,
        title: 'New Skill Exchange application',
        body: `${applicant.fullName} applied to "${listing.title}". Review the application before approving and locking tokens.`,
        link: '/skill-exchange',
      });
      return application;
    }, this.#db());
  }

  async listMyRequestApplications(ownerId) {
    const { rows } = await this.#db().query(
      `SELECT la.*, l.owner_id AS listing_owner_id, l.title AS listing_title,
              l.price_tokens, l.category, u.full_name AS applicant_name,
              u.enrollment_id AS applicant_enrollment, u.completion_rate AS applicant_completion_rate
       FROM listing_applications la
       JOIN listings l ON l.id = la.listing_id
       JOIN users u ON u.id = la.applicant_id
       WHERE l.owner_id = $1 OR la.applicant_id = $1
       ORDER BY la.created_at DESC`,
      [ownerId]
    );
    return rows;
  }

  async approveRequestApplication(listingId, applicationId, owner, { deadlineHours = 48 } = {}) {
    if (!owner.can('contract')) throw new ForbiddenError('Verify your student email before approving applications.');
    const hrs = Number(deadlineHours);
    if (!ALLOWED_DEADLINE_HOURS.includes(hrs)) {
      throw new ValidationError('Deadline must be 24, 48, or 72 hours.');
    }

    return withTransaction(async (tx) => {
      const { rows: listingRows } = await tx.query('SELECT * FROM listings WHERE id = $1 FOR UPDATE', [listingId]);
      const listing = listingRows[0];
      if (!listing) throw new NotFoundError('Listing not found.');
      if (listing.owner_id !== owner.id) throw new ForbiddenError('Only the request owner can approve applications.');
      if (listing.listing_type !== 'REQUEST' || listing.status !== 'Active') {
        throw new ValidationError('This request is no longer available for approval.');
      }

      const { rows: applicationRows } = await tx.query(
        'SELECT * FROM listing_applications WHERE id = $1 AND listing_id = $2 FOR UPDATE',
        [applicationId, listingId]
      );
      const application = applicationRows[0];
      if (!application) throw new NotFoundError('Application not found.');
      if (application.status !== 'Pending') throw new ValidationError('This application has already been reviewed.');

      const { rows: applicantRows } = await tx.query(
        'SELECT email_verified, suspended FROM users WHERE id = $1',
        [application.applicant_id]
      );
      if (!applicantRows[0] || !applicantRows[0].email_verified || applicantRows[0].suspended) {
        throw new ForbiddenError('This applicant is no longer eligible to start a contract.');
      }

      await tx.query(
        `UPDATE listing_applications SET status = 'Approved', updated_at = NOW() WHERE id = $1`,
        [application.id]
      );
      const { rows: declinedRows } = await tx.query(
        `UPDATE listing_applications SET status = 'Rejected', updated_at = NOW()
         WHERE listing_id = $1 AND id <> $2 AND status = 'Pending'
         RETURNING applicant_id`,
        [listingId, application.id]
      );

      const contract = await this.#createAssignedContract(tx, {
        listing,
        requesterId: owner.id,
        providerId: application.applicant_id,
        deadlineHours: hrs,
        notificationUserId: application.applicant_id,
        notificationTitle: 'Your application was approved',
        notificationBody: `Your application for "${listing.title}" was approved. The contract is ready to start.`,
      });

      for (const declined of declinedRows) {
        await this.notifications.create(tx, {
          userId: declined.applicant_id,
          title: 'Request filled by another applicant',
          body: `The owner selected another applicant for "${listing.title}".`,
          link: '/skill-exchange',
        });
      }
      return { contract, applicationId: application.id };
    }, this.#db());
  }

  async rejectRequestApplication(listingId, applicationId, owner) {
    return withTransaction(async (tx) => {
      const { rows: listingRows } = await tx.query('SELECT * FROM listings WHERE id = $1 FOR UPDATE', [listingId]);
      const listing = listingRows[0];
      if (!listing) throw new NotFoundError('Listing not found.');
      if (listing.owner_id !== owner.id) throw new ForbiddenError('Only the request owner can reject applications.');

      const { rows } = await tx.query(
        `UPDATE listing_applications SET status = 'Rejected', updated_at = NOW()
         WHERE id = $1 AND listing_id = $2 AND status = 'Pending'
         RETURNING *`,
        [applicationId, listingId]
      );
      if (!rows[0]) throw new NotFoundError('Pending application not found.');
      await this.notifications.create(tx, {
        userId: rows[0].applicant_id,
        title: 'Application not selected',
        body: `The owner did not select your application for "${listing.title}".`,
        link: '/skill-exchange',
      });
      return rows[0];
    }, this.#db());
  }

  async #createAssignedContract(tx, {
    listing, requesterId, providerId, deadlineHours,
    notificationUserId, notificationTitle, notificationBody,
  }) {
    await this.cooldowns.assertAllowed(tx, requesterId, providerId, 'CONTRACT');
    const { payout, burnFee } = this.releaseStrategy.calculate({
      escrowAmount: listing.price_tokens,
      effortTier: listing.effort_tier,
    });
    const deadlineAt = new Date(Date.now() + deadlineHours * 3600 * 1000);
    const { rows } = await tx.query(
      `INSERT INTO contracts
        (listing_id, requester_id, provider_id, status, effort_tier, escrow_amount, burn_fee, provider_payout, deadline_hours, deadline_at, assigned_at)
       VALUES ($1, $2, $3, 'Assigned', $4, $5, $6, $7, $8, $9, NOW())
       RETURNING *`,
      [listing.id, requesterId, providerId, listing.effort_tier, listing.price_tokens, burnFee, payout, deadlineHours, deadlineAt]
    );
    const contract = rows[0];

    const spendCmd = new EscrowContractCommand({
      userId: requesterId,
      amount: listing.price_tokens,
      contractId: contract.id,
      description: `Escrow locked for "${listing.title}"`,
      idempotencyKey: `contract-lock:${contract.id}`,
    });
    await spendCmd.execute(tx, this.ledger);
    await tx.query(`UPDATE listings SET status = 'Fulfilled' WHERE id = $1`, [listing.id]);
    await this.events.notify(tx, {
      contractId: contract.id,
      from: 'Open',
      to: 'Assigned',
      message: `Contract assigned (${deadlineHours}h deadline). ${listing.price_tokens} Skill Tokens locked in escrow (5% burn fee on completion: ${burnFee}).`,
    });
    await this.notifications.create(tx, {
      userId: notificationUserId,
      title: notificationTitle,
      body: notificationBody,
      link: `/contracts/${contract.id}`,
    });
    return contract;
  }

  /**
   * Accepts a REQUEST (actor = provider) or instant-books an OFFER (actor = requester).
   * Atomically locks escrow using SELECT ... FOR UPDATE via EscrowContractCommand.
   */
  async createAndAssignContract(listingId, actor, { deadlineHours = 48 } = {}) {
    if (!actor.can('contract')) throw new ForbiddenError('Verify your student email before starting contracts.');
    const hrs = Number(deadlineHours);
    if (!ALLOWED_DEADLINE_HOURS.includes(hrs)) {
      throw new ValidationError('Deadline must be 24, 48, or 72 hours.');
    }

    return withTransaction(async (tx) => {
      const { rows: listRows } = await tx.query('SELECT * FROM listings WHERE id = $1 FOR UPDATE', [listingId]);
      const listing = listRows[0];
      if (!listing) throw new NotFoundError('Listing not found.');
      if (listing.status !== 'Active') throw new ValidationError('This listing is no longer active.');
      if (listing.owner_id === actor.id) throw new ValidationError('You cannot accept your own listing.');
      if (listing.listing_type !== 'OFFER') {
        throw new ValidationError('Request listings require owner approval. Apply to the request instead.');
      }

      return this.#createAssignedContract(tx, {
        listing,
        requesterId: actor.id,
        providerId: listing.owner_id,
        deadlineHours: hrs,
        notificationUserId: listing.owner_id,
        notificationTitle: 'New contract assigned',
        notificationBody: `${actor.fullName} booked "${listing.title}". Audit chat is now open.`,
      });
    }, this.#db());
  }

  async listMyContracts(userId) {
    const { rows } = await this.#db().query(
      `SELECT c.*, l.title, l.listing_type, l.category, l.is_mock_viva,
              req.full_name AS requester_name, prov.full_name AS provider_name
       FROM contracts c
       JOIN listings l ON l.id = c.listing_id
       JOIN users req ON req.id = c.requester_id
       JOIN users prov ON prov.id = c.provider_id
       WHERE c.requester_id = $1 OR c.provider_id = $1
       ORDER BY c.created_at DESC`,
      [userId]
    );
    return rows;
  }

  async getContractDetail(contractId, actor) {
    const db = this.#db();
    const { rows } = await db.query(
      `SELECT c.*, l.title, l.description, l.category, l.acceptance_criteria, l.listing_type, l.is_mock_viva,
              req.full_name AS requester_name, req.enrollment_id AS requester_enrollment, req.completion_rate AS requester_completion_rate,
              prov.full_name AS provider_name, prov.enrollment_id AS provider_enrollment, prov.completion_rate AS provider_completion_rate
       FROM contracts c
       JOIN listings l ON l.id = c.listing_id
       JOIN users req ON req.id = c.requester_id
       JOIN users prov ON prov.id = c.provider_id
       WHERE c.id = $1`,
      [contractId]
    );
    const contract = rows[0];
    if (!contract) throw new NotFoundError('Contract not found.');
    const allowed = actor.isAdmin || actor.id === contract.requester_id || actor.id === contract.provider_id;
    if (!allowed) throw new ForbiddenError('You do not have access to this contract.');

    const [disputeRes, reviewsRes] = await Promise.all([
      db.query(
        `SELECT d.*, aa.status AS ai_status, aa.result AS ai_result
         FROM disputes d
         LEFT JOIN ai_audits aa ON aa.id = d.ai_summary_audit_id
         WHERE d.contract_id = $1`,
        [contractId]
      ),
      db.query(
        `SELECT r.*, u.full_name AS reviewer_name FROM reviews r JOIN users u ON u.id = r.reviewer_id WHERE r.contract_id = $1`,
        [contractId]
      ),
    ]);

    return {
      contract,
      dispute: disputeRes.rows[0] || null,
      reviews: reviewsRes.rows,
    };
  }

  async #lockContract(tx, contractId) {
    const { rows } = await tx.query('SELECT * FROM contracts WHERE id = $1 FOR UPDATE', [contractId]);
    if (!rows[0]) throw new NotFoundError('Contract not found.');
    return rows[0];
  }

  async startWork(contractId, actor) {
    return withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      if (c.provider_id !== actor.id) throw new ForbiddenError('Only the provider can start work.');
      getContractState(c.status).assertTransitionTo(CONTRACT_STATUS.IN_PROGRESS);
      const { rows } = await tx.query(
        `UPDATE contracts SET status = 'InProgress' WHERE id = $1 RETURNING *`,
        [contractId]
      );
      await this.events.notify(tx, {
        contractId,
        from: c.status,
        to: 'InProgress',
        message: 'Provider started work on this contract.',
      });
      return rows[0];
    }, this.#db());
  }

  async submitDeliverable(contractId, actor, { deliverableUrl = '', deliverableNotes = '' }) {
    if (!deliverableNotes || deliverableNotes.trim().length < 10) {
      throw new ValidationError('Provide deliverable notes (10+ characters).', { deliverableNotes: 'Minimum 10 characters.' });
    }
    return withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      if (c.provider_id !== actor.id) throw new ForbiddenError('Only the provider can submit deliverables.');
      getContractState(c.status).assertTransitionTo(CONTRACT_STATUS.SUBMITTED);
      const autoReleaseAt = new Date(Date.now() + env.autoReleaseHours * 3600 * 1000);
      const { rows } = await tx.query(
        `UPDATE contracts
         SET status = 'Submitted', deliverable_url = $1, deliverable_notes = $2, submitted_at = NOW(), auto_release_at = $3
         WHERE id = $4
         RETURNING *`,
        [deliverableUrl.trim() || null, deliverableNotes.trim(), autoReleaseAt, contractId]
      );
      await this.events.notify(tx, {
        contractId,
        from: c.status,
        to: 'Submitted',
        message: `Deliverable submitted. ${env.autoReleaseHours}h auto-release timer started.`,
      });
      await this.notifications.create(tx, {
        userId: c.requester_id,
        title: 'Deliverable submitted',
        body: `Review and approve or request changes within ${env.autoReleaseHours} hours.`,
        link: `/contracts/${contractId}`,
      });
      return rows[0];
    }, this.#db());
  }

  async requestRevision(contractId, actor, feedback) {
    if (!feedback || feedback.trim().length < 10) {
      throw new ValidationError('Provide mandatory revision feedback (10+ characters).', { feedback: 'Minimum 10 characters.' });
    }
    return withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      if (c.requester_id !== actor.id) throw new ForbiddenError('Only the requester can request revisions.');
      getContractState(c.status).assertTransitionTo(CONTRACT_STATUS.IN_PROGRESS);
      if (c.revision_count >= MAX_REVISIONS) {
        throw new ValidationError(`Maximum ${MAX_REVISIONS} revision rounds used. You can now raise a dispute.`);
      }
      const nextDeadline = new Date(Math.max(Date.now(), new Date(c.deadline_at || Date.now()).getTime()) + env.revisionExtensionHours * 3600 * 1000);
      const { rows } = await tx.query(
        `UPDATE contracts
         SET status = 'InProgress', revision_count = revision_count + 1, deadline_at = $1, auto_release_at = NULL
         WHERE id = $2
         RETURNING *`,
        [nextDeadline, contractId]
      );
      await this.events.notify(tx, {
        contractId,
        from: c.status,
        to: 'InProgress',
        message: `Revision #${c.revision_count + 1} requested (+${env.revisionExtensionHours}h deadline): ${feedback.trim()}`,
      });
      return rows[0];
    }, this.#db());
  }

  async #completeContract(tx, c, reasonLabel) {
    getContractState(c.status).assertTransitionTo(CONTRACT_STATUS.COMPLETED);
    await this.ledger.releaseEscrow(tx, {
      requesterId: c.requester_id,
      providerId: c.provider_id,
      totalLocked: c.escrow_amount,
      burnFee: c.burn_fee,
      description: reasonLabel,
      referenceId: c.id,
      idempotencyKeyPrefix: `contract-complete:${c.id}`,
    });
    await this.cooldowns.record(tx, c.requester_id, c.provider_id, 'CONTRACT', c.id);
    const { rows } = await tx.query(
      `UPDATE contracts SET status = 'Completed', auto_release_at = NULL, completed_at = NOW() WHERE id = $1 RETURNING *`,
      [c.id]
    );
    await touchLearningStreak(tx, c.requester_id);
    await touchLearningStreak(tx, c.provider_id);
    await this.events.notify(tx, {
      contractId: c.id,
      from: c.status,
      to: 'Completed',
      message: `${reasonLabel}. ${c.provider_payout} tokens released to provider (${c.burn_fee} burned). Chat is now read-only.`,
    });
    return rows[0];
  }

  async approveWork(contractId, actor) {
    return withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      if (c.requester_id !== actor.id) throw new ForbiddenError('Only the requester can approve work.');
      return this.#completeContract(tx, c, 'Work approved by requester');
    }, this.#db());
  }

  async requestMutualCancel(contractId, actor) {
    return withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      if (actor.id !== c.requester_id && actor.id !== c.provider_id) {
        throw new ForbiddenError('Only contract participants can request cancellation.');
      }
      if (![CONTRACT_STATUS.ASSIGNED, CONTRACT_STATUS.IN_PROGRESS].includes(c.status)) {
        throw new ValidationError('Mutual cancellation is only available during Assigned or InProgress.');
      }

      // If the other party already requested cancellation within the 24h window -> finalize!
      if (c.cancel_requested_by && c.cancel_requested_by !== actor.id && c.cancel_expires_at && new Date(c.cancel_expires_at) > new Date()) {
        getContractState(c.status).assertTransitionTo(CONTRACT_STATUS.CANCELLED);
        await this.ledger.refundEscrow(tx, {
          requesterId: c.requester_id,
          amount: c.escrow_amount,
          description: `Mutual cancellation refund for contract ${contractId}`,
          referenceId: contractId,
          idempotencyKey: `mutual-cancel:${contractId}`,
        });
        const { rows } = await tx.query(
          `UPDATE contracts SET status = 'Cancelled', cancel_requested_by = NULL, cancel_expires_at = NULL WHERE id = $1 RETURNING *`,
          [contractId]
        );
        await this.events.notify(tx, {
          contractId,
          from: c.status,
          to: 'Cancelled',
          message: 'Two-party mutual cancellation confirmed. 100% refunded with no penalty. Chat is now read-only.',
        });
        return rows[0];
      }

      const expiresAt = new Date(Date.now() + env.mutualCancelWindowHours * 3600 * 1000);
      const { rows } = await tx.query(
        `UPDATE contracts SET cancel_requested_by = $1, cancel_expires_at = $2 WHERE id = $3 RETURNING *`,
        [actor.id, expiresAt, contractId]
      );
      await this.events.notify(tx, {
        contractId,
        from: c.status,
        to: c.status,
        message: `${actor.fullName} requested mutual cancellation (${env.mutualCancelWindowHours}h confirmation window).`,
      });
      return rows[0];
    }, this.#db());
  }

  async raiseDispute(contractId, actor, { reason, evidenceUrl = '' }) {
    if (!reason || reason.trim().length < 15) {
      throw new ValidationError('Describe the dispute clearly (15+ characters).', { reason: 'Minimum 15 characters.' });
    }
    const db = this.#db();
    let contract;
    let dispute;
    await withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      if (actor.id !== c.requester_id && actor.id !== c.provider_id) {
        throw new ForbiddenError('Only participants can raise a dispute.');
      }
      getContractState(c.status).assertTransitionTo(CONTRACT_STATUS.DISPUTED);

      const { rows: dispRows } = await tx.query(
        `INSERT INTO disputes (contract_id, raised_by, reason, evidence_url)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [contractId, actor.id, reason.trim(), evidenceUrl.trim() || null]
      );
      dispute = dispRows[0];

      const { rows } = await tx.query(
        `UPDATE contracts SET status = 'Disputed', auto_release_at = NULL WHERE id = $1 RETURNING *`,
        [contractId]
      );
      contract = rows[0];

      await this.events.notify(tx, {
        contractId,
        from: c.status,
        to: 'Disputed',
        message: `Dispute raised by ${actor.fullName}: ${reason.trim()}`,
      });
    }, db);

    // Async AI Dispute Evidence Summarizer (non-blocking)
    scheduleBackgroundTask('Dispute evidence summary', async () => {
      const [listRes, msgRes] = await Promise.all([
        db.query('SELECT title, acceptance_criteria FROM listings WHERE id = $1', [contract.listing_id]),
        db.query('SELECT message_type, content, created_at FROM contract_messages WHERE contract_id = $1 ORDER BY created_at ASC', [contractId]),
      ]);
      const summaryAudit = await this.aiAuditor.summarizeDispute(contractId, {
        listing: listRes.rows[0],
        messages: msgRes.rows,
        deliverableUrl: contract.deliverable_url,
        deliverableNotes: contract.deliverable_notes,
        reason: dispute.reason,
      });
      await db.query('UPDATE disputes SET ai_summary_audit_id = $1 WHERE id = $2', [summaryAudit.id, dispute.id]);
    });

    return { contract, dispute };
  }

  async submitDisputeRebuttal(contractId, actor, rebuttal) {
    if (!rebuttal || rebuttal.trim().length < 15) {
      throw new ValidationError('Provide your rebuttal (15+ characters).');
    }
    return withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      if (c.status !== CONTRACT_STATUS.DISPUTED) throw new ValidationError('Contract is not disputed.');
      if (actor.id !== c.requester_id && actor.id !== c.provider_id) {
        throw new ForbiddenError('Only participants can submit a rebuttal.');
      }
      const { rows } = await tx.query(
        `UPDATE disputes SET rebuttal = $1, rebuttal_by = $2, rebuttal_at = NOW()
         WHERE contract_id = $3 AND raised_by <> $2 AND rebuttal IS NULL
         RETURNING *`,
        [rebuttal.trim(), actor.id, contractId]
      );
      if (!rows[0]) throw new ValidationError('Only the opposing party can submit a single rebuttal.');
      await this.events.notify(tx, {
        contractId,
        from: 'Disputed',
        to: 'Disputed',
        message: `Dispute rebuttal submitted by ${actor.fullName}.`,
      });
      return rows[0];
    }, this.#db());
  }

  async resolveDispute(contractId, admin, { outcome, note = '' }) {
    if (!admin.can('admin:disputes')) throw new ForbiddenError('Administrator access required.');
    const strategy = getArbitrationStrategy(outcome);

    return withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      getContractState(c.status).assertTransitionTo(strategy.nextStatus);

      const result = await strategy.execute(tx, this.ledger, c, note);
      await tx.query(
        `UPDATE contracts SET status = $1, completed_at = CASE WHEN $1 = 'Completed' THEN NOW() ELSE completed_at END WHERE id = $2`,
        [result.nextStatus, contractId]
      );
      await tx.query(
        `UPDATE disputes SET outcome = $1, admin_note = $2, resolved_by = $3, resolved_at = NOW() WHERE contract_id = $4`,
        [outcome, note.trim() || null, admin.id, contractId]
      );
      await this.events.notify(tx, {
        contractId,
        from: 'Disputed',
        to: result.nextStatus,
        message: `Admin resolved dispute via ${outcome}${note ? `: ${note.trim()}` : ''}. Chat is now read-only.`,
      });
      return result;
    }, this.#db());
  }

  async addReview(contractId, reviewer, { rating, comment = '' }) {
    const score = Number(rating);
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      throw new ValidationError('Rating must be between 1 and 5.', { rating: 'Choose 1 to 5 stars.' });
    }
    const db = this.#db();
    return withTransaction(async (tx) => {
      const c = await this.#lockContract(tx, contractId);
      if (c.status !== CONTRACT_STATUS.COMPLETED) {
        throw new ValidationError('Reviews can only be left after contract completion.');
      }
      if (reviewer.id !== c.requester_id && reviewer.id !== c.provider_id) {
        throw new ForbiddenError('Only participants can leave a review.');
      }
      const revieweeId = reviewer.id === c.requester_id ? c.provider_id : c.requester_id;
      const { rows } = await tx.query(
        `INSERT INTO reviews (contract_id, reviewer_id, reviewee_id, rating, comment)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [contractId, reviewer.id, revieweeId, score, comment.trim()]
      );
      return rows[0];
    }, db);
  }

  /**
   * Auto-expiry job: refunds 100% of overdue Assigned/InProgress contracts
   * and applies -10% completion_rate penalty to the provider.
   */
  async expireOverdueContracts() {
    const db = this.#db();
    const { rows } = await db.query(
      `SELECT id FROM contracts
       WHERE status IN ('Assigned', 'InProgress') AND deadline_at IS NOT NULL AND deadline_at < NOW()`
    );
    const expiredIds = [];
    for (const r of rows) {
      await withTransaction(async (tx) => {
        const c = await this.#lockContract(tx, r.id);
        if (!['Assigned', 'InProgress'].includes(c.status)) return;
        getContractState(c.status).assertTransitionTo(CONTRACT_STATUS.EXPIRED);

        await this.ledger.refundEscrow(tx, {
          requesterId: c.requester_id,
          amount: c.escrow_amount,
          description: `Deadline expired auto-refund for contract ${c.id}`,
          referenceId: c.id,
          idempotencyKey: `expire-refund:${c.id}`,
        });
        await tx.query(
          `UPDATE users SET completion_rate = GREATEST(0, completion_rate - $1) WHERE id = $2`,
          [env.expiryCompletionPenaltyPct, c.provider_id]
        );
        await tx.query(`UPDATE contracts SET status = 'Expired' WHERE id = $1`, [c.id]);
        await this.events.notify(tx, {
          contractId: c.id,
          from: c.status,
          to: 'Expired',
          message: `Deadline missed. Contract expired, 100% refunded to requester, and -${env.expiryCompletionPenaltyPct}% completion penalty applied. Chat is now read-only.`,
        });
        expiredIds.push(c.id);
      }, db);
    }
    return expiredIds;
  }

  /**
   * 48-hour auto-release timer for Submitted contracts if requester stays silent.
   */
  async autoReleaseSubmittedContracts() {
    const db = this.#db();
    const { rows } = await db.query(
      `SELECT id FROM contracts
       WHERE status = 'Submitted' AND auto_release_at IS NOT NULL AND auto_release_at < NOW()`
    );
    const releasedIds = [];
    for (const r of rows) {
      await withTransaction(async (tx) => {
        const c = await this.#lockContract(tx, r.id);
        if (c.status !== 'Submitted') return;
        await this.#completeContract(tx, c, '48h auto-release (requester inactive)');
        releasedIds.push(c.id);
      }, db);
    }
    return releasedIds;
  }
}
