import { Router, type RequestHandler } from 'express';
import type { Env } from '../../../platform/env.js';
import { currentUser } from '../../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../../platform/http/validate.js';
import { authRateLimit as limiter } from '../middleware/rate-limit.js';
import { metaOf } from '../middleware/request-meta.js';
import {
  correctEmailSchema,
  resendVerificationSchema,
  verifyEmailSchema,
  type CorrectEmailInput,
  type VerifyEmailInput,
} from './email-verification.schemas.js';
import type { EmailVerificationService } from './email-verification.service.js';

export interface EmailVerificationRouterDependencies {
  readonly env: Env;
  readonly service: EmailVerificationService;
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/auth/verify-email`. Every route needs a signed-in user:
 * a link is redeemed by the account it was issued to, never by whoever
 * happens to hold it (see `EmailVerificationService.verify`).
 */
export const createEmailVerificationRouter = ({
  env,
  service,
  requireAuth,
}: EmailVerificationRouterDependencies): Router => {
  const router = Router();

  router.post(
    '/',
    limiter(env, 10, 15),
    requireAuth,
    requireJsonBody,
    validateBody(verifyEmailSchema),
    async (req, res) => {
      const { token } = req.body as VerifyEmailInput;
      const user = await service.verify(currentUser(req), token, metaOf(req));
      res.json({ user });
    },
  );

  router.post(
    '/send',
    limiter(env, 3, 15),
    requireAuth,
    requireJsonBody,
    validateBody(resendVerificationSchema),
    async (req, res) => {
      await service.resend(currentUser(req), metaOf(req));
      res.status(202).json({ ok: true });
    },
  );

  // The person who mistyped the address at registration: only an account that has not verified it. It
  // mails an address the caller chooses, with no new account needed: the same budget as registering.
  router.post(
    '/address',
    limiter(env, 5, 60),
    requireAuth,
    requireJsonBody,
    validateBody(correctEmailSchema),
    async (req, res) => {
      const user = await service.correctEmail(
        currentUser(req),
        req.body as CorrectEmailInput,
        metaOf(req),
      );
      res.json({ user });
    },
  );

  return router;
};
