import { Router } from 'express';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import type { LetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import type { BotCheck } from '../../platform/security/bot-check/bot-check.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from './auth.schemas.js';
import { createAuthService } from './auth.service.js';
import { createAddressClaimService } from './address-claim/address-claim.service.js';
import {
  claimAddressSchema,
  type ClaimAddressInput,
} from './address-claim/address-claim.schemas.js';
import { AddressClaimableError } from './address-claim/release-address.js';
import { createRequireAuth } from './middleware/auth.middleware.js';
import {
  clearAllCookies,
  clearAuthCookies,
  refreshCookieOf,
  setAuthCookies,
  setChallengeCookie,
} from './session/cookies.js';
import { createEmailVerificationRouter } from './email-verification/email-verification.routes.js';
import { createEmailVerificationService } from './email-verification/email-verification.service.js';
import type { GoogleOAuthClient } from './google/google-client.js';
import { createGoogleAuthRouter } from './google/google.routes.js';
import { createPasswordResetRouter } from './password-reset/password-reset.routes.js';
import { createPasswordResetService } from './password-reset/password-reset.service.js';
import { authRateLimit as limiter } from './middleware/rate-limit.js';
import { metaOf } from './middleware/request-meta.js';
import { createTwoFactorLoginRouter } from './two-factor/two-factor.routes.js';
import { createTwoFactorLoginService } from './two-factor/two-factor-login.service.js';
import { createTwoFactorService } from './two-factor/two-factor.service.js';

export interface AuthRouterDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  /** Absent when Google sign-in is not configured: its routes then simply do not exist. */
  readonly googleClient?: GoogleOAuthClient | undefined;
  /** The bot check in front of the two public forms of this router: registering and asking for a password reset (never signing in). */
  readonly botCheck: BotCheck;
}

/** Builds the router of `/api/auth`: registering, signing in and out, renewing, and the flows that hang off them. */
export const createAuthRouter = ({
  env,
  logger,
  mailer,
  googleClient,
  botCheck,
}: AuthRouterDependencies): Router => {
  const service = createAuthService({ env, logger });
  const verification = createEmailVerificationService({ env, logger, mailer });
  const claims = createAddressClaimService({ env, logger, mailer, sessions: service });
  const passwordReset = createPasswordResetService({
    env,
    logger,
    mailer,
    addressClaims: claims,
  });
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

  router.use(
    '/password-reset',
    createPasswordResetRouter({ env, logger, service: passwordReset, botCheck }),
  );

  router.use(
    '/2fa',
    createTwoFactorLoginRouter({ env, service: twoFactorLogin, sessions: service }),
  );

  router.post(
    '/register',
    limiter(env, 5, 60),
    requireJsonBody,
    validateBody(registerSchema),
    // After the shape is checked, so a typo costs the visitor no proof; before anything is looked up or made.
    botCheck.gate('register'),
    async (req, res) => {
      const meta = metaOf(req);
      const input = req.body as RegisterInput;
      let registered;
      try {
        registered = await service.register(input, meta);
      } catch (error) {
        // The address is held by an account that never verified it: no account is made. The inbox's owner is
        // mailed a link to take the address over (the name and password are chosen there), and the person
        // at the form is told so - the same answer whoever they are.
        if (error instanceof AddressClaimableError) {
          await claims.request(input.email, meta);
          res.status(202).json({ claimSent: true });
          return;
        }
        throw error;
      }
      const { user, tokens } = registered;

      // The account exists and the session is valid whether or not the email
      // goes out: a mail outage must not block sign-up. The user can ask again.
      try {
        await verification.send(user, meta);
      } catch (error) {
        logger.error({ err: error, userId: user.id }, 'Failed to send the verification email');
      }

      // The browser may still hold a sign-in (the same account's or another's): it ends here, not in 30 days.
      await service.endPresentedSignIn(refreshCookieOf(req), meta);
      setAuthCookies(res, env, tokens);
      res.status(201).json({ user });
    },
  );

  // The inbox's owner takes over an address that an unverified account holds (see `address-claim`): the
  // link's page sends the name and the password chosen there, and the answer is a signed-in new account.
  router.post(
    '/claim-address',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(claimAddressSchema),
    async (req, res) => {
      const meta = metaOf(req);
      const { user, tokens } = await claims.confirm(req.body as ClaimAddressInput, meta);
      await service.endPresentedSignIn(refreshCookieOf(req), meta);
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
      const meta = metaOf(req);
      const outcome = await service.login(req.body as LoginInput, meta);
      if (outcome.kind === 'two_factor') {
        // The password was right but the account wants a code: no session yet, only the challenge. What the
        // browser holds now stays until the code is given - a half sign-in ends nothing.
        setChallengeCookie(res, env, outcome.challengeToken);
        res.json({ twoFactorRequired: true });
        return;
      }
      await service.endPresentedSignIn(refreshCookieOf(req), meta);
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
      // Whatever went wrong, the browser must not keep presenting these cookies. Only the session's two: a
      // refresh that fails is also what a visitor with no session gets on every page load, and the code
      // challenge of a sign-in half done must survive a reload of its page.
      clearAuthCookies(res, env);
      next(error);
    }
  });

  router.post('/logout', async (req, res) => {
    await service.logout(refreshCookieOf(req), metaOf(req));
    clearAllCookies(res, env);
    // The browser empties its HTTP cache for this origin too: whatever it kept before every answer was
    // no-store, or kept against the header, goes with the sign-out. (Not "storage" or "cookies": the theme
    // is not the person's, and the cookies are cleared one by one above.) Iron rule S9.
    res.set('Clear-Site-Data', '"cache"');
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
};
