import { Router } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.js';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createQueryRoutes({ queryService, auth }) {
  const router = Router();
  const submitLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10 });

  router.post(
    '/',
    submitLimiter,
    auth.optionalAuth,
    asyncRoute(async (req, res) => {
      const query = await queryService.submit({ ...(req.body || {}), userId: req.user?.id || null });
      res.status(201).json({ query });
    })
  );

  return router;
}
