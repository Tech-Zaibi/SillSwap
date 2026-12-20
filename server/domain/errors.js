/**
 * Centralized typed domain errors mapped to HTTP status codes in errorHandler middleware.
 */
export class AppError extends Error {
  constructor(message, statusCode = 400, code = undefined) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code || this.constructor.name;
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Please fix the highlighted fields.', fields = {}) {
    super(message, 400, 'ValidationError');
    this.fields = fields;
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication failed.') {
    super(message, 401, 'AuthenticationError');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action.') {
    super(message, 403, 'ForbiddenError');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Requested resource was not found.') {
    super(message, 404, 'NotFoundError');
  }
}

export class InsufficientTokensException extends AppError {
  constructor(needed, available) {
    super(`Insufficient Skill Tokens: need ${needed}, have ${available} available.`, 400, 'InsufficientTokensException');
    this.needed = needed;
    this.available = available;
  }
}

export class InvalidStateTransitionException extends AppError {
  constructor(from, to, message) {
    super(message || `Cannot transition contract from "${from}" to "${to}".`, 409, 'InvalidStateTransitionException');
    this.from = from;
    this.to = to;
  }
}

export class CooldownActiveException extends AppError {
  constructor(message, retryAfter = null) {
    super(message, 409, 'CooldownActiveException');
    this.retryAfter = retryAfter;
  }
}

export class ExternalServiceUnavailableError extends AppError {
  constructor(message = 'External service is temporarily unavailable.') {
    super(message, 503, 'ExternalServiceUnavailableError');
  }
}
