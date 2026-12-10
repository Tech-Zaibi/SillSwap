import { Router } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.js';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createAuthRoutes({ authService, auth }) {
  const router = Router();
  const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 });

  router.post(
    '/register',
    authLimiter,
    asyncRoute(async (req, res) => {
      const result = await authService.register(req.body || {});
      res.status(201).json(result);
    })
  );

  router.post(
    '/login',
    authLimiter,
    asyncRoute(async (req, res) => {
      const { email, password } = req.body || {};
      const result = await authService.login(email, password);
      res.json(result);
    })
  );

  router.post(
    '/verify-email',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const result = await authService.verifyEmail(req.user.id, req.body?.code);
      res.json(result);
    })
  );

  router.post(
    '/resend-verification',
    auth.authenticate,
    authLimiter,
    asyncRoute(async (req, res) => {
      const result = await authService.resendVerification(req.user.id);
      res.json(result);
    })
  );

  router.post(
    '/demo-login',
    asyncRoute(async (req, res) => {
      const { userId } = req.body || {};
      const result = await authService.loginAs(userId);
      res.json(result);
    })
  );

  router.get(
    '/me',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const user = await authService.getUser(req.user.id);
      res.json({ user });
    })
  );

  return router;
}
