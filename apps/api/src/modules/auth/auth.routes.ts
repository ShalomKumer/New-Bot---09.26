import { Router } from 'express';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import type { Mailer } from '../../platform/mail/mailer.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from './auth.schemas.js';
import { createAuthService } from './auth.service.js';
import { createRequireAuth } from './auth.middleware.js';
import {
  clearAuthCookies,
  clearChallengeCookie,
  refreshCookieOf,
  setAuthCookies,
  setChallengeCookie,
} from './cookies.js';
import { createEmailVerificationRouter } from './email-verification/email-verification.routes.js';
import { createEmailVerificationService } from './email-verification/email-verification.service.js';
import type { GoogleOAuthClient } from './google/google-client.js';
import { createGoogleAuthRouter } from './google/google.routes.js';
import { createPasswordResetRouter } from './password-reset/password-reset.routes.js';
import { createPasswordResetService } from './password-reset/password-reset.service.js';
import { authRateLimit as limiter } from './rate-limit.js';
import { metaOf } from './request-meta.js';
import { createTwoFactorLoginRouter } from './two-factor/two-factor.routes.js';
import { createTwoFactorLoginService } from './two-factor/two-factor-login.service.js';
import { createTwoFactorService } from './two-factor/two-factor.service.js';

export interface AuthRouterDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: Mailer;
  /** Absent when Google sign-in is not configured: its routes then simply do not exist. */
  readonly googleClient?: GoogleOAuthClient | undefined;
}

export const createAuthRouter = ({
  env,
  logger,
  mailer,
  googleClient,
}: AuthRouterDependencies): Router => {
  const service = createAuthService({ env, logger });
  const verification = createEmailVerificationService({ env, logger, mailer });
  const passwordReset = createPasswordResetService({ env, logger, mailer });
  const requireAuth = createRequireAuth(env);
  const twoFactorLogin = createTwoFactorLoginService({
    logger,
    twoFactor: createTwoFactorService({ env, logger, mailer }),
    sessions: service,
  });
  const router = Router();

  if (googleClient !== undefined) {
    router.use(
      '/google',
      createGoogleAuthRouter({
        env,
        logger,
        client: googleClient,
        sessions: service,
        requireAuth,
      }),
    );
  }

  router.use(
    '/verify-email',
    createEmailVerificationRouter({ env, service: verification, requireAuth }),
  );

  router.use('/password-reset', createPasswordResetRouter({ env, logger, service: passwordReset }));

  router.use('/2fa', createTwoFactorLoginRouter({ env, service: twoFactorLogin }));

  router.post(
    '/register',
    limiter(env, 5, 60),
    requireJsonBody,
    validateBody(registerSchema),
    async (req, res) => {
      const meta = metaOf(req);
      const { user, tokens } = await service.register(req.body as RegisterInput, meta);

      // The account exists and the session is valid whether or not the email
      // goes out: a mail outage must not block sign-up. The user can ask again.
      try {
        await verification.send(user, meta);
      } catch (error) {
        logger.error({ err: error, userId: user.id }, 'Failed to send the verification email');
      }

      setAuthCookies(res, env, tokens);
      res.status(201).json({ user });
    },
  );

  router.post(
    '/login',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(loginSchema),
    async (req, res) => {
      const outcome = await service.login(req.body as LoginInput, metaOf(req));
      if (outcome.kind === 'two_factor') {
        // The password was right but the account wants a code: no session yet, only the challenge.
        setChallengeCookie(res, env, outcome.challengeToken);
        res.json({ twoFactorRequired: true });
        return;
      }
      setAuthCookies(res, env, outcome.tokens);
      res.json({ user: outcome.user });
    },
  );

  router.post('/refresh', limiter(env, 60, 15), async (req, res, next) => {
    try {
      const tokens = await service.refresh(refreshCookieOf(req), metaOf(req));
      setAuthCookies(res, env, tokens);
      res.json({ ok: true });
    } catch (error) {
      // Whatever went wrong, the browser must not keep presenting these cookies.
      clearAuthCookies(res, env);
      next(error);
    }
  });

  router.post('/logout', async (req, res) => {
    await service.logout(refreshCookieOf(req), metaOf(req));
    clearAuthCookies(res, env);
    clearChallengeCookie(res, env);
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
};
