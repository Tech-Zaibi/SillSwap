import { env } from '../config/env.js';

export function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, message = 'Too many requests. Please try again later.' } = {}) {
  const hits = new Map();

  return (req, res, next) => {
    if (env.nodeEnv === 'test') return next();
    const now = Date.now();
    const key = `${req.ip || 'unknown'}:${req.baseUrl}:${req.path}`;
    const entry = hits.get(key);

    if (!entry || now - entry.start >= windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ error: message, code: 'RateLimitError' });
    }
    return next();
  };
}
