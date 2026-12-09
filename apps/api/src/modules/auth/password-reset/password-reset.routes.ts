import { Router } from 'express';
import type { Env } from '../../../platform/env.js';
import type { Logger } from '../../../platform/logger.js';
import type { BotCheck } from '../../../platform/security/bot-check/bot-check.js';
import { requireJsonBody, validateBody } from '../../../platform/http/validate.js';
import { clearAllCookies } from '../session/cookies.js';
import { authRateLimit as limiter } from '../middleware/rate-limit.js';
import { metaOf } from '../middleware/request-meta.js';
import {
  requestPasswordResetSchema,
  resetPasswordSchema,
  type RequestPasswordResetInput,
  type ResetPasswordInput,
} from './password-reset.schemas.js';
import type { PasswordResetService } from './password-reset.service.js';

export interface PasswordResetRouterDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly service: PasswordResetService;
  /** The bot check in front of the request form (the form with the new password has a secret link of its own and is not checked). */
  readonly botCheck: BotCheck;
}

/**
 * Mounted at `/api/auth/password-reset`. Both routes are public: whoever forgot the password
 * cannot sign in. What protects them is that the link is secret, short-lived and single-use, that
 * the request route reveals nothing about which addresses have an account, and the rate limits.
 */
export const createPasswordResetRouter = ({
  env,
  logger,
  service,
  botCheck,
}: PasswordResetRouterDependencies): Router => {
  const router = Router();

  router.post(
    '/request',
    limiter(env, 5, 15),
    requireJsonBody,
    validateBody(requestPasswordResetSchema),
    // A bot is stopped before the lookup and the mail; the answer stays the same for every address once it passes.
    botCheck.gate('password-reset'),
    async (req, res) => {
      const { email } = req.body as RequestPasswordResetInput;

      // Answered first, identically for every address: how long the lookup and the mail take
      // would otherwise tell a caller which addresses are registered.
      res.status(202).json({ ok: true });

      try {
        await service.request(email, metaOf(req));
      } catch (error) {
        logger.error({ err: error }, 'Failed to handle a password-reset request');
      }
    },
  );

  router.post(
    '/',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(resetPasswordSchema),
    async (req, res) => {
      const { token, password, twoFactorCode } = req.body as ResetPasswordInput;
      await service.reset(token, password, twoFactorCode, metaOf(req));
      // Whatever cookies this browser holds belong to a session that no longer exists.
      clearAllCookies(res, env);
      res.json({ ok: true });
    },
  );

  return router;
};
