import { User } from '../../src/domain/models/User.js';
import { AuthError, UnauthorizedError } from '../../src/domain/errors.js';

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  if (typeof req.query?.token === 'string' && req.query.token) {
    return req.query.token;
  }
  return null;
}

export function createAuthMiddleware({ authService, userRepo }) {
  async function loadUserFromToken(token) {
    if (!token) return null;
    let payload;
    try {
      payload = authService.verifyToken(token);
    } catch {
      throw new AuthError('Your session has expired. Please log in again.');
    }
    const rec = await userRepo.findById(payload.sub);
    if (!rec) throw new AuthError('Account not found.');
    if (rec.suspended) throw new AuthError('This account is suspended. Contact an administrator.');
    return User.fromRecord(rec);
  }

  async function authenticate(req, _res, next) {
    try {
      const token = extractToken(req);
      if (!token) throw new AuthError('Please log in to continue.');
      req.user = await loadUserFromToken(token);
      next();
    } catch (err) {
      next(err);
    }
  }

  async function optionalAuth(req, _res, next) {
    try {
      const token = extractToken(req);
      req.user = token ? await loadUserFromToken(token) : null;
      next();
    } catch {
      req.user = null;
      next();
    }
  }

  function requireRole(...roles) {
    return (req, _res, next) => {
      if (!req.user) return next(new AuthError('Please log in to continue.'));
      if (!roles.includes(req.user.role)) {
        return next(new UnauthorizedError('You do not have permission to perform this action.'));
      }
      return next();
    };
  }

  return { authenticate, optionalAuth, requireRole };
}
