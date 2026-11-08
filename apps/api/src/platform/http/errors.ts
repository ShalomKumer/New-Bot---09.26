/**
 * An error we raised on purpose and are happy to describe to the caller.
 * Anything that is not an AppError is treated as a bug and reported generically,
 * so internal details never leak to a client.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  /** Optional structured detail that is safe to show the caller (e.g. validation issues). */
  readonly details: unknown;

  constructor(message: string, statusCode: number, code: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, new.target);
  }
}

export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

export class ValidationError extends AppError {
  constructor(issues: readonly ValidationIssue[]) {
    super('Invalid request', 400, 'VALIDATION_ERROR', issues);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = 'CONFLICT') {
    super(message, 409, code);
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message = 'Request body must be JSON') {
    super(message, 415, 'UNSUPPORTED_MEDIA_TYPE');
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request') {
    super(message, 400, 'BAD_REQUEST');
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Not allowed') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests') {
    super(message, 429, 'TOO_MANY_REQUESTS');
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Not available right now') {
    super(message, 503, 'SERVICE_UNAVAILABLE');
  }
}

/** Whether an error is one of ours, whose code and message may be shown to the client. */
export const isAppError = (error: unknown): error is AppError => error instanceof AppError;
