import multer from 'multer';
import {
  AppError,
  AuthError,
  InsufficientTokensError,
  InvalidAmountError,
  InvalidTransitionError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../src/domain/errors.js';
import { FILE_LIMITS } from '../../src/utils/validators.js';

function statusForError(err) {
  if (err instanceof ValidationError || err instanceof InvalidAmountError || err instanceof InsufficientTokensError) {
    return 400;
  }
  if (err instanceof AuthError) return 401;
  if (err instanceof UnauthorizedError) return 403;
  if (err instanceof NotFoundError) return 404;
  if (err instanceof InvalidTransitionError) return 409;
  return 400;
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_COUNT'
        ? `You can attach up to ${FILE_LIMITS.maxFiles} files.`
        : err.code === 'LIMIT_FILE_SIZE'
          ? `Each file must be under ${FILE_LIMITS.maxFileMB} MB.`
          : err.message;
    return res.status(400).json({
      error: message,
      code: 'ValidationError',
      fields: { files: message },
    });
  }

  if (err instanceof AppError) {
    const body = { error: err.message, code: err.name };
    if (err.fields) body.fields = err.fields;
    if (err instanceof InsufficientTokensError) {
      body.needed = err.needed;
      body.available = err.available;
    }
    return res.status(statusForError(err)).json(body);
  }

  console.error(err);
  return res.status(500).json({
    error: 'Something went wrong on the server.',
    code: 'InternalError',
  });
}
