import type { RequestHandler } from 'express';
import type { ZodError, ZodTypeAny, z } from 'zod';
import { UnsupportedMediaTypeError, ValidationError } from './errors.js';

/** The validation error the client sees: each failed field by its path and message. */
const validationErrorOf = (error: ZodError): ValidationError =>
  new ValidationError(
    error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  );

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
      next(validationErrorOf(result.error));
      return;
    }
    req.body = result.data as z.infer<TSchema>;
    next();
  };

/**
 * The query string, parsed the same way: unknown parameters, a parameter given twice, and an
 * operator object (`?q[$ne]=x`) are all refused by the schema. Express 5 makes `req.query` read-only,
 * so the typed result is returned instead of replacing it - call it from the handler.
 */
export const parseQuery = <TSchema extends ZodTypeAny>(
  schema: TSchema,
  query: unknown,
): z.infer<TSchema> => {
  const result = schema.safeParse(query);
  if (!result.success) throw validationErrorOf(result.error);
  return result.data as z.infer<TSchema>;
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
