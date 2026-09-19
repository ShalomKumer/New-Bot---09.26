import type { Request } from 'express';
import { NotFoundError, UnauthorizedError } from './errors.js';
import type { PublicUser } from '../../modules/auth/auth.service.js';

/** The signed-in user. `requireAuth` runs first, so this is a type guard, not a check. */
export const currentUser = (req: Request): PublicUser => {
  if (req.user === undefined) throw new UnauthorizedError();
  return req.user;
};

/** Express guarantees this on a matched `:id` route; only the type needs convincing. */
export const idParam = (req: Request): string => {
  const id = req.params['id'];
  if (typeof id !== 'string') throw new NotFoundError();
  return id;
};
