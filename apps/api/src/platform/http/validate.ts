import type { RequestHandler } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { UnsupportedMediaTypeError, ValidationError } from './errors.js';

/**
 * Validate and replace `req.body` with the parsed, typed result.
 * Unknown fields are rejected by the schemas themselves (`.strict()`), so a
 * client cannot smuggle in a field the handler did not expect.
 */
export const validateBody =
  <TSchema extends ZodTypeAny>(schema: TSchema): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(
        new ValidationError(
          result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        ),
      );
      return;
    }
    req.body = result.data as z.infer<TSchema>;
    next();
  };

/**
 * Part of the CSRF defence: an HTML form cannot send `application/json`, so
 * refusing anything else on state-changing routes means a form on a hostile
 * site can never drive them, even if a cookie were somehow attached.
 */
export const requireJsonBody: RequestHandler = (req, _res, next) => {
  if (!req.is('application/json')) {
    next(new UnsupportedMediaTypeError());
    return;
  }
  next();
};
