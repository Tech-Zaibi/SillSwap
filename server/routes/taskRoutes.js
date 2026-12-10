import { Router } from 'express';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createTaskRoutes({ taskService, escrowService, reviewService, auth, upload }) {
  const router = Router();

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const rawSkills = req.query.skills;
      const skills = Array.isArray(rawSkills)
        ? rawSkills.filter(Boolean)
        : typeof rawSkills === 'string' && rawSkills.trim()
          ? rawSkills.split(',').map((s) => s.trim()).filter(Boolean)
          : [];
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const offset = req.query.offset ? Number(req.query.offset) : 0;
      const { tasks, total } = await taskService.listTasksPaged({
        ...req.query,
        skills,
        limit,
        offset,
      });
      res.json({ tasks, total, limit: limit ?? tasks.length, offset });
    })
  );

  router.get(
    '/mine',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const data = await taskService.listMyTasks(req.user.id);
      res.json(data);
    })
  );

  router.get(
    '/:id',
    asyncRoute(async (req, res) => {
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const task = await taskService.createTask(req.user.id, req.body || {});
      res.status(201).json({ task });
    })
  );

  router.patch(
    '/:id',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const task = await taskService.updateTask(req.params.id, req.user.id, req.body || {});
      res.json({ task });
    })
  );

  router.post(
    '/:id/apply',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const task = await taskService.applyToTask(req.params.id, req.user.id, req.body?.message);
      res.json({ task });
    })
  );

  router.delete(
    '/:id/applications/mine',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const task = await taskService.withdrawApplication(req.params.id, req.user.id);
      res.json({ task });
    })
  );

  router.post(
    '/:id/applications/:appId/accept',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      await escrowService.acceptApplication(req.params.id, req.params.appId, req.user.id);
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/:id/start',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      await escrowService.startWork(req.params.id, req.user.id);
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/:id/submit',
    auth.authenticate,
    upload.array('files'),
    asyncRoute(async (req, res) => {
      await escrowService.submitWork(req.params.id, req.user.id, {
        text: req.body?.text,
        link: req.body?.link || '',
        files: req.files || [],
      });
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/:id/approve',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      await escrowService.approveWork(req.params.id, req.user.id);
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/:id/revision',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      await escrowService.requestRevision(req.params.id, req.user.id, req.body?.note);
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/:id/dispute',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      await escrowService.raiseDispute(req.params.id, req.user.id, req.body?.reason);
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/:id/dispute/rebuttal',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      await escrowService.submitDisputeRebuttal(req.params.id, req.user.id, req.body?.rebuttal);
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.post(
    '/:id/cancel',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      await escrowService.cancelTask(req.params.id, req.user.id);
      const task = await taskService.getTask(req.params.id);
      res.json({ task });
    })
  );

  router.get(
    '/:id/messages',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const messages = await taskService.getMessages(req.params.id, req.user);
      res.json({ messages });
    })
  );

  router.post(
    '/:id/messages',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const message = await taskService.postMessage(req.params.id, req.user, req.body?.text);
      res.status(201).json({ message });
    })
  );

  router.get(
    '/:id/review',
    asyncRoute(async (req, res) => {
      const review = await reviewService.getReviewForTask(req.params.id);
      res.json({ review });
    })
  );

  router.post(
    '/:id/review',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const review = await reviewService.addReview(req.params.id, req.user.id, req.body || {});
      res.status(201).json({ review });
    })
  );

  return router;
}
