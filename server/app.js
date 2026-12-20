import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env.js';
import { getPool } from './db/pool.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { asyncHandler } from './middleware/asyncHandler.js';
import { errorHandler } from './middleware/errorHandler.js';
import { EscrowLedgerService } from './services/EscrowLedgerService.js';
import { PairwiseCooldownService } from './services/PairwiseCooldownService.js';
import { NotificationService } from './services/NotificationService.js';
import { AuthService } from './services/AuthService.js';
import { AIAuditorService } from './services/ai/AIAuditorService.js';
import { RepoContextExtractor } from './services/ai/RepoContextExtractor.js';
import { MockProjectService } from './services/MockProjectService.js';
import { MarketplaceService } from './services/MarketplaceService.js';
import { ChatService } from './services/ChatService.js';
import { GamificationService } from './services/GamificationService.js';
import { AdminService } from './services/AdminService.js';
import { ContactQueryService } from './services/ContactQueryService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');

export function createApp({ pool = null, aiAdapter = null, repoExtractor = null } = {}) {
  const poolGetter = () => pool || getPool();

  const ledger = new EscrowLedgerService(pool);
  const cooldowns = new PairwiseCooldownService();
  const notifications = new NotificationService(pool);
  const aiAuditor = new AIAuditorService({ pool, adapter: aiAdapter });
  const extractor = repoExtractor || new RepoContextExtractor();

  const authService = new AuthService({ pool, ledger, notifications });
  const projectService = new MockProjectService({ pool, ledger, cooldowns, aiAuditor, repoExtractor: extractor, notifications });
  const marketplaceService = new MarketplaceService({ pool, ledger, cooldowns, aiAuditor, notifications });
  const chatService = new ChatService(pool);
  const gamificationService = new GamificationService({ pool, ledger });
  const adminService = new AdminService(pool);
  const contactQueryService = new ContactQueryService(pool);

  const auth = createAuthMiddleware(poolGetter);

  const app = express();
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: { error: 'Too many login attempts. Try again later.', code: 'RateLimitError' },
  });
  const registrationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    message: { error: 'Too many registration attempts. Try again later.', code: 'RateLimitError' },
  });
  const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 6,
    message: { error: 'Too many verification attempts. Try again later.', code: 'RateLimitError' },
  });
  const aiScopeLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 30,
    message: { error: 'Too many AI scoping requests. Try again later.', code: 'RateLimitError' },
  });
  const contactQueryLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    message: { error: 'Too many contact submissions. Try again later.', code: 'RateLimitError' },
  });

  // ---------- Health ----------
  app.get('/api/health', asyncHandler(async (_req, res) => {
    try {
      await poolGetter().query('SELECT 1');
    } catch {
      return res.status(503).json({ ok: false, database: 'unavailable' });
    }
    res.json({
      ok: true,
      database: 'postgresql',
      allowedEmailDomain: env.allowedEmailDomain,
      aiProvider: aiAuditor.adapter.providerName,
    });
  }));

  // ---------- Auth & Campus Identity ----------
  app.post('/api/auth/register', registrationLimiter, asyncHandler(async (req, res) => {
    const result = await authService.register(req.body || {});
    res.status(201).json(result);
  }));
  app.post('/api/auth/login', loginLimiter, asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    res.json(await authService.login(email, password));
  }));
  app.post('/api/auth/verify-otp', otpLimiter, auth.authenticate, asyncHandler(async (req, res) => {
    const user = await authService.verifyOtp(req.user.id, req.body?.code);
    res.json({ user });
  }));
  app.post('/api/auth/resend-otp', otpLimiter, auth.authenticate, asyncHandler(async (req, res) => {
    res.json(await authService.resendOtp(req.user.id));
  }));
  app.get('/api/auth/me', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ user: await authService.getSelfProfile(req.user.id) });
  }));

  // ---------- Users & Public Ledger Profile ----------
  app.get('/api/users/:id', asyncHandler(async (req, res) => {
    res.json({ user: await authService.getPublicProfile(req.params.id) });
  }));
  app.patch('/api/users/me', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ user: await authService.updateProfile(req.user.id, req.body || {}) });
  }));

  // ---------- Wallet / Double-Entry Ledger ----------
  app.get('/api/wallet/ledger', auth.authenticate, asyncHandler(async (req, res) => {
    const limit = Math.min(100, Number(req.query.limit || 50));
    const offset = Math.max(0, Number(req.query.offset || 0));
    const entries = await ledger.getLedgerForUser(req.user.id, { limit, offset });
    res.json({ entries });
  }));

  // ---------- Notifications ----------
  app.get('/api/notifications', auth.authenticate, asyncHandler(async (req, res) => {
    const [items, unread] = await Promise.all([
      notifications.listForUser(req.user.id),
      notifications.unreadCount(req.user.id),
    ]);
    res.json({ notifications: items, unread });
  }));
  app.patch('/api/notifications/:id/read', auth.authenticate, asyncHandler(async (req, res) => {
    await notifications.markRead(req.user.id, req.params.id);
    res.json({ ok: true });
  }));
  app.post('/api/notifications/read-all', auth.authenticate, asyncHandler(async (req, res) => {
    await notifications.markAllRead(req.user.id);
    res.json({ ok: true });
  }));

  // ---------- Module A: Mock Projects (PBL) ----------
  app.get('/api/projects', auth.optionalAuth, asyncHandler(async (req, res) => {
    res.json({ projects: await projectService.listProjects(req.user?.id || null) });
  }));
  app.get('/api/projects/:id', auth.optionalAuth, asyncHandler(async (req, res) => {
    res.json(await projectService.getProjectWorkspace(req.params.id, req.user?.id || null));
  }));
  app.post('/api/projects/:id/enroll', auth.authenticate, asyncHandler(async (req, res) => {
    res.status(201).json({ enrollment: await projectService.enroll(req.params.id, req.user) });
  }));
  app.patch('/api/projects/:id/milestones', auth.authenticate, asyncHandler(async (req, res) => {
    const enrollment = await projectService.updateMilestones(req.params.id, req.user.id, req.body?.completedMilestones);
    res.json({ enrollment });
  }));
  app.post('/api/projects/:id/submit', auth.authenticate, asyncHandler(async (req, res) => {
    const result = await projectService.submitProject(req.params.id, req.user, req.body || {});
    res.status(202).json(result);
  }));
  app.post('/api/submissions/:id/peer-review', auth.authenticate, asyncHandler(async (req, res) => {
    const result = await projectService.submitPeerReview(req.params.id, req.user, req.body || {});
    res.status(202).json(result);
  }));

  // ---------- Module B: Peer Marketplace & Escrow ----------
  app.get('/api/listings', asyncHandler(async (req, res) => {
    res.json({ listings: await marketplaceService.listListings(req.query) });
  }));
  app.get('/api/listings/mine/applications', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ applications: await marketplaceService.listMyRequestApplications(req.user.id) });
  }));
  app.post('/api/listings', auth.authenticate, asyncHandler(async (req, res) => {
    res.status(201).json({ listing: await marketplaceService.createListing(req.user, req.body || {}) });
  }));
  app.post('/api/listings/:id/applications', auth.authenticate, asyncHandler(async (req, res) => {
    const application = await marketplaceService.applyToRequest(req.params.id, req.user, req.body?.message);
    res.status(201).json({ application });
  }));
  app.post('/api/listings/:id/applications/:applicationId/approve', auth.authenticate, asyncHandler(async (req, res) => {
    const result = await marketplaceService.approveRequestApplication(
      req.params.id,
      req.params.applicationId,
      req.user,
      req.body || {}
    );
    res.status(201).json(result);
  }));
  app.post('/api/listings/:id/applications/:applicationId/reject', auth.authenticate, asyncHandler(async (req, res) => {
    const application = await marketplaceService.rejectRequestApplication(req.params.id, req.params.applicationId, req.user);
    res.json({ application });
  }));
  app.post('/api/listings/:id/accept', auth.authenticate, asyncHandler(async (req, res) => {
    const contract = await marketplaceService.createAndAssignContract(req.params.id, req.user, req.body || {});
    res.status(201).json({ contract });
  }));

  app.get('/api/contracts/mine', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ contracts: await marketplaceService.listMyContracts(req.user.id) });
  }));
  app.get('/api/contracts/:id', auth.authenticate, asyncHandler(async (req, res) => {
    res.json(await marketplaceService.getContractDetail(req.params.id, req.user));
  }));
  app.post('/api/contracts/:id/start', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ contract: await marketplaceService.startWork(req.params.id, req.user) });
  }));
  app.post('/api/contracts/:id/submit', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ contract: await marketplaceService.submitDeliverable(req.params.id, req.user, req.body || {}) });
  }));
  app.post('/api/contracts/:id/revision', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ contract: await marketplaceService.requestRevision(req.params.id, req.user, req.body?.feedback) });
  }));
  app.post('/api/contracts/:id/approve', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ contract: await marketplaceService.approveWork(req.params.id, req.user) });
  }));
  app.post('/api/contracts/:id/cancel-mutual', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ contract: await marketplaceService.requestMutualCancel(req.params.id, req.user) });
  }));
  app.post('/api/contracts/:id/dispute', auth.authenticate, asyncHandler(async (req, res) => {
    res.status(201).json(await marketplaceService.raiseDispute(req.params.id, req.user, req.body || {}));
  }));
  app.post('/api/contracts/:id/dispute/rebuttal', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ dispute: await marketplaceService.submitDisputeRebuttal(req.params.id, req.user, req.body?.rebuttal) });
  }));
  app.post('/api/contracts/:id/reviews', auth.authenticate, asyncHandler(async (req, res) => {
    res.status(201).json({ review: await marketplaceService.addReview(req.params.id, req.user, req.body || {}) });
  }));

  // ---------- Module C: Contract-Scoped Audit Chat (3s REST polling) ----------
  app.get('/api/contracts/:id/messages', auth.authenticate, asyncHandler(async (req, res) => {
    res.json(await chatService.getMessages(req.params.id, req.user, { after: req.query.after || null }));
  }));
  app.post('/api/contracts/:id/messages', auth.authenticate, asyncHandler(async (req, res) => {
    res.status(201).json({ message: await chatService.postMessage(req.params.id, req.user, req.body || {}) });
  }));

  // ---------- Module D: AI Auditor & Copilot ----------
  app.post('/api/ai/scope-task', aiScopeLimiter, auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ suggestion: await aiAuditor.scopeTask(req.body?.draft) });
  }));
  app.get('/api/ai/audits/:id', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ audit: await aiAuditor.getAuditById(req.params.id, req.user) });
  }));
  app.post('/api/ai/audits/:id/appeal', auth.authenticate, asyncHandler(async (req, res) => {
    res.json({ audit: await aiAuditor.contestAudit(req.params.id, req.user, req.body?.reason) });
  }));

  // ---------- Module E: Gamified Token Sinks ----------
  app.get('/api/shop', auth.authenticate, asyncHandler(async (req, res) => {
    res.json(await gamificationService.getShopCatalog(req.user.id));
  }));
  app.post('/api/shop/streak-shield', auth.authenticate, asyncHandler(async (req, res) => {
    res.json(await gamificationService.buyStreakShield(req.user));
  }));
  app.post('/api/shop/showcase-unlock', auth.authenticate, asyncHandler(async (req, res) => {
    res.json(await gamificationService.buyShowcaseUnlock(req.user));
  }));
  app.post('/api/shop/urgent-flare', auth.authenticate, asyncHandler(async (req, res) => {
    res.json(await gamificationService.applyUrgentFlare(req.user, req.body?.listingId));
  }));
  app.post('/api/shop/offer-boost', auth.authenticate, asyncHandler(async (req, res) => {
    res.json(await gamificationService.applyOfferBoost(req.user, req.body?.listingId));
  }));

  // ---------- Admin Queues ----------
  app.get('/api/admin/overview', auth.authenticate, auth.requireRole('ADMIN'), asyncHandler(async (req, res) => {
    res.json(await adminService.getOverview(req.user));
  }));
  app.post('/api/admin/contracts/:id/resolve', auth.authenticate, auth.requireRole('ADMIN'), asyncHandler(async (req, res) => {
    res.json(await marketplaceService.resolveDispute(req.params.id, req.user, req.body || {}));
  }));
  app.post('/api/admin/submissions/:id/approve', auth.authenticate, auth.requireRole('ADMIN'), asyncHandler(async (req, res) => {
    res.json({ submission: await projectService.adminApproveSubmission(req.params.id) });
  }));
  app.patch('/api/admin/users/:id/suspend', auth.authenticate, auth.requireRole('ADMIN'), asyncHandler(async (req, res) => {
    await adminService.setUserSuspended(req.user, req.params.id, req.body?.suspended);
    res.json({ ok: true });
  }));
  app.patch('/api/admin/queries/:id', auth.authenticate, auth.requireRole('ADMIN'), asyncHandler(async (req, res) => {
    const query = await adminService.setContactQueryStatus(req.user, req.params.id, req.body?.status);
    res.json({ query });
  }));

  // ---------- Contact Queries ----------
  app.post('/api/queries', contactQueryLimiter, auth.optionalAuth, asyncHandler(async (req, res) => {
    const query = await contactQueryService.submit(req.body || {});
    res.status(201).json({ query });
  }));

  if (env.nodeEnv === 'production' && fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NotFoundError' });
  });

  app.use(errorHandler);

  return {
    app,
    services: {
      ledger,
      cooldowns,
      notifications,
      aiAuditor,
      authService,
      projectService,
      marketplaceService,
      chatService,
      gamificationService,
      adminService,
    },
  };
}
