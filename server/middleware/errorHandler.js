import { AppError } from '../domain/errors.js';

/**
 * Centralized Express error handler mapping typed domain errors
 * to predictable JSON responses so the API never leaks stack traces.
 */
export function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body must contain valid JSON.', code: 'ValidationError' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.', code: 'PayloadTooLargeError' });
  }

  if (err instanceof AppError) {
    const body = { error: err.message, code: err.code };
    if (err.fields) body.fields = err.fields;
    if (err.needed !== undefined) body.needed = err.needed;
    if (err.available !== undefined) body.available = err.available;
    if (err.retryAfter) body.retryAfter = err.retryAfter;
    return res.status(err.statusCode).json(body);
  }

  // PostgreSQL unique/check violation fallback
  if (err?.code === '23505') {
    return res.status(409).json({ error: 'This record already exists.', code: 'ConflictError' });
  }
  if (err?.code === '23514') {
    return res.status(400).json({ error: 'Input violates a database integrity rule.', code: 'ValidationError' });
  }

  console.error('[SkillSwap Error]', err);
  return res.status(500).json({
    error: 'Something went wrong on the server. Please try again.',
    code: 'InternalError',
  });
}
