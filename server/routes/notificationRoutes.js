import { Router } from 'express';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createNotificationRoutes({ notificationService, hub, auth }) {
  const router = Router();
  router.use(auth.authenticate);

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const notifications = await notificationService.list(req.user.id);
      res.json({ notifications });
    })
  );

  router.get(
    '/unread-count',
    asyncRoute(async (req, res) => {
      const count = await notificationService.unreadCount(req.user.id);
      res.json({ count });
    })
  );

  router.get('/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ userId: req.user.id })}\n\n`);

    const unsubscribe = hub.subscribe(req.user.id, res);
    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        unsubscribe();
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  router.patch(
    '/:id/read',
    asyncRoute(async (req, res) => {
      await notificationService.markRead(req.params.id, req.user.id);
      res.json({ ok: true });
    })
  );

  router.post(
    '/read-all',
    asyncRoute(async (req, res) => {
      await notificationService.markAllRead(req.user.id);
      res.json({ ok: true });
    })
  );

  return router;
}
