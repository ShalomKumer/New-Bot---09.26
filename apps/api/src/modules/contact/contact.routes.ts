import { Router, type RequestHandler } from 'express';
import type { Env } from '../../platform/env.js';
import { currentUser } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { authRateLimit as limiter } from '../auth/middleware/rate-limit.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import {
  accountMessageSchema,
  visitorMessageSchema,
  type AccountMessageInput,
  type VisitorMessageInput,
} from './contact.schemas.js';
import type { ContactService } from './contact.service.js';

export interface ContactRouterDependencies {
  readonly env: Env;
  readonly service: ContactService;
  /** Any signed-in account: unverified or not having accepted the documents is no reason to be unable to ask for help. */
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/contact`: writing to the operator. Open to a visitor, because the people who most need
 * to write are the ones who cannot sign in. The answer is the same whoever the address is - nothing here
 * says whether an account exists.
 */
export const createContactRouter = ({
  env,
  service,
  requireAuth,
}: ContactRouterDependencies): Router => {
  const router = Router();

  router.post(
    '/',
    limiter(env, 5, 60),
    requireJsonBody,
    validateBody(visitorMessageSchema),
    async (req, res) => {
      await service.sendAsVisitor(req.body as VisitorMessageInput, metaOf(req));
      res.status(201).json({ sent: true });
    },
  );

  router.post(
    '/me',
    requireAuth,
    limiter(env, 10, 60),
    requireJsonBody,
    validateBody(accountMessageSchema),
    async (req, res) => {
      await service.sendAsAccount(
        currentUser(req).id,
        req.body as AccountMessageInput,
        metaOf(req),
      );
      res.status(201).json({ sent: true });
    },
  );

  return router;
};
