import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from '../logger.js';
import { isAppError, NotFoundError } from './errors.js';
import { loggableUrl } from './request-log.js';

/** The last route: anything that matched nothing becomes a 404 for the error handler to answer. */
export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new NotFoundError());
};

interface ClientFacingError {
  readonly status: number;
  readonly message: string;
}

/**
 * Recognise client errors thrown by middleware we did not write (body parsers,
 * CORS, and friends). They follow the `http-errors` shape and mark themselves
 * `expose: true` when the message is safe to show. Without this, a request with
 * an oversized or malformed body would be reported as a server bug.
 */
const asClientFacingError = (error: unknown): ClientFacingError | null => {
  if (typeof error !== 'object' || error === null) return null;

  const candidate = error as {
    status?: unknown;
    statusCode?: unknown;
    expose?: unknown;
    message?: unknown;
  };

  const status =
    typeof candidate.status === 'number'
      ? candidate.status
      : typeof candidate.statusCode === 'number'
        ? candidate.statusCode
        : null;

  if (status === null || status < 400 || status > 499) return null;
  if (candidate.expose !== true) return null;

  return {
    status,
    message: typeof candidate.message === 'string' ? candidate.message : 'Bad request',
  };
};

/**
 * Single exit point for every error.
 *
 * Expected errors are reported with their own code and message. Anything else is
 * a bug: logged in full for us, and returned to the caller as a bare 500 with no
 * message, stack, or internal detail.
 */
export const createErrorHandler = (logger: Logger): ErrorRequestHandler => {
  return (error, req, res, _next) => {
    if (isAppError(error)) {
      logger.warn(
        { code: error.code, statusCode: error.statusCode, path: loggableUrl(req.path) },
        error.message,
      );
      res.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      });
      return;
    }

    const clientError = asClientFacingError(error);
    if (clientError !== null) {
      logger.warn(
        { statusCode: clientError.status, path: loggableUrl(req.path) },
        'Rejected malformed client request',
      );
      res
        .status(clientError.status)
        .json({ error: { code: 'BAD_REQUEST', message: clientError.message } });
      return;
    }

    logger.error(
      { err: error, path: loggableUrl(req.path), method: req.method },
      'Unhandled error',
    );
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
  };
};
