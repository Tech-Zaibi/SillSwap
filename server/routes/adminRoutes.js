import { Router } from 'express';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createAdminRoutes({ adminService, escrowService, taskService, queryService, auth }) {
  const router = Router();
  router.use(auth.authenticate, auth.requireRole('admin'));

  router.get(
    '/stats',
    asyncRoute(async (req, res) => {
      const stats = await adminService.getStats(req.user.id);
      res.json({ stats });
    })
  );

  router.get(
    '/tasks',
    asyncRoute(async (req, res) => {
      const tasks = await adminService.listAllTasks(req.user.id);
      res.json({ tasks });
    })
  );

  router.get(
    '/transactions',
    asyncRoute(async (req, res) => {
      const transactions = await adminService.listAllTransactions(req.user.id);
      res.json({ transactions });
    })
  );

  router.get(
    '/queries',
    asyncRoute(async (_req, res) => {
      const queries = await queryService.list();
      res.json({ queries });
    })
  );

  router.get(
    '/queries/open-count',
    asyncRoute(async (_req, res) => {
      const count = await queryService.getOpenCount();
      res.json({ count });
    })
  );

  router.patch(
    '/queries/:id/status',
    asyncRoute(async (req, res) => {
      const query = await queryService.setStatus(req.params.id, req.body?.status);
      res.json({ query });
    })
  );

  router.patch(
    '/users/:id/suspend',
    asyncRoute(async (req, res) => {
      await adminService.setSuspended(req.user.id, req.params.id, Boolean(req.body?.suspended));
      res.json({ ok: true });
    })
  );

  router.post(
    '/tasks/:id/resolve',
    asyncRoute(async (req, res) => {
      const { decision, providerShare, note } = req.body || {};
      await escrowService.resolveDispute(req.params.id, req.user.id, decision, { providerShare, note });
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/tasks/:id/review-escalation/resolve',
    asyncRoute(async (req, res) => {
      const { decision, note } = req.body || {};
      await escrowService.resolveReviewEscalation(req.params.id, req.user.id, decision, note);
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  return router;
}
