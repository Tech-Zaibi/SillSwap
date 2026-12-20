import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getPool } from '../db/pool.js';
import { User } from '../domain/User.js';
import { AuthenticationError, ForbiddenError } from '../domain/errors.js';

function extractBearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
}

export function createAuthMiddleware(poolGetter = getPool) {
  async function loadUser(token) {
    let payload;
    try {
      payload = jwt.verify(token, env.jwtSecret);
    } catch {
      throw new AuthenticationError('Your session has expired. Please log in again.');
    }
    const { rows } = await poolGetter().query('SELECT * FROM users WHERE id = $1', [payload.sub]);
    if (!rows[0]) throw new AuthenticationError('Account not found.');
    if (rows[0].suspended) throw new AuthenticationError('Your account is suspended. Contact an administrator.');
    return new User(rows[0]);
  }

  async function authenticate(req, _res, next) {
    try {
      const token = extractBearer(req);
      if (!token) throw new AuthenticationError('Please log in to continue.');
      req.user = await loadUser(token);
      next();
    } catch (err) {
      next(err);
    }
  }

  async function optionalAuth(req, _res, next) {
    try {
      const token = extractBearer(req);
      req.user = token ? await loadUser(token) : null;
      next();
    } catch {
      req.user = null;
      next();
    }
  }

  function requireRole(...roles) {
    return (req, _res, next) => {
      if (!req.user) return next(new AuthenticationError('Please log in to continue.'));
      if (!roles.includes(req.user.role)) return next(new ForbiddenError('Administrator access required.'));
      return next();
    };
  }

  return { authenticate, optionalAuth, requireRole };
}
