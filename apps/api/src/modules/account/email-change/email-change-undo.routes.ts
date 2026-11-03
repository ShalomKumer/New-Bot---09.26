import { Router } from 'express';
import type { Env } from '../../../platform/env.js';
import { requireJsonBody, validateBody } from '../../../platform/http/validate.js';
import { clearAllCookies } from '../../auth/session/cookies.js';
import { authRateLimit as limiter } from '../../auth/middleware/rate-limit.js';
import { metaOf } from '../../auth/middleware/request-meta.js';
import { undoEmailChangeSchema, type UndoEmailChangeInput } from './email-change-undo.schemas.js';
import type { EmailChangeUndoService } from './email-change-undo.service.js';

export interface EmailChangeUndoRouterDependencies {
  readonly env: Env;
  readonly service: EmailChangeUndoService;
}

/**
 * Mounted at `/api/auth/email-change-undo`. PUBLIC, like the password-reset link: the person who
 * lost the account to a changed address cannot sign in. What protects it is that the link is secret,
 * single-use and sent only to the address that was taken off, that two-factor is asked for when the
 * account has it, and the rate limit.
 */
export const createEmailChangeUndoRouter = ({
  env,
  service,
}: EmailChangeUndoRouterDependencies): Router => {
  const router = Router();

  router.post(
    '/',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(undoEmailChangeSchema),
    async (req, res) => {
      const { token, password, twoFactorCode } = req.body as UndoEmailChangeInput;
      await service.undo(token, password, twoFactorCode, metaOf(req));
      // Whatever cookies this browser holds belong to a session that no longer exists.
      clearAllCookies(res, env);
      res.json({ ok: true });
    },
  );

  return router;
};
