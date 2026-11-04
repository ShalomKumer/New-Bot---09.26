import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { Env } from '../../../platform/env.js';
import { AppError } from '../../../platform/http/errors.js';
import { currentUser } from '../../../platform/http/request-helpers.js';
import type { Logger } from '../../../platform/logger.js';
import type { SessionIssuer } from '../auth.service.js';
import {
  clearAuthCookies,
  refreshCookieOf,
  setAuthCookies,
  setChallengeCookie,
  setGrantCookie,
} from '../session/cookies.js';
import { authRateLimit } from '../middleware/rate-limit.js';
import { metaOf } from '../middleware/request-meta.js';
import { GoogleAuthError, type GoogleOAuthClient } from './google-client.js';
import { createGoogleAuthService, GoogleSignInError } from './google-auth.service.js';
import {
  clearHandshakeCookie,
  createHandshake,
  createHandshakeSealer,
  HANDSHAKE_COOKIE,
  setHandshakeCookie,
  stateMatches,
} from './oauth-handshake.js';

/**
 * Every way the flow can end without a session. These are the ONLY values
 * that reach the browser's URL - short codes, never Google's messages.
 */
export type GoogleCallbackFailure =
  | 'cancelled'
  | 'invalid_state'
  | 'google_failed'
  | 'email_unverified'
  | 'link_required'
  | 'address_held'
  | 'account_suspended'
  /** Only on the add-password round trip: Google answered with another account than the linked one. */
  | 'wrong_account'
  /** Only on the add-password round trip: the account got a password in the meantime. */
  | 'password_already_set'
  | 'server_error';

export interface GoogleRouterDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly client: GoogleOAuthClient;
  readonly sessions: SessionIssuer;
  /** Only the add-password round trip starts from a signed-in account. */
  readonly requireAuth: RequestHandler;
}

/** One query parameter as a non-empty string, or `undefined` (a missing, empty or repeated parameter counts as missing). */
const queryString = (req: Request, key: string): string | undefined => {
  const value = req.query[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

/** The Google handshake cookie of the request, if it carries one. */
const handshakeCookieOf = (req: Request): string | undefined =>
  (req.cookies as Record<string, string | undefined> | undefined)?.[HANDSHAKE_COOKIE];

/** Where the web app lets a signed-in account choose its first password. */
const ADD_PASSWORD_PATH = '/account/add-password';

/**
 * Browser-facing OAuth endpoints. Unlike the JSON API, both answer with
 * redirects, because the caller is a navigating browser, not fetch().
 * The destination is always derived from WEB_APP_URL - nothing in the request
 * can steer it.
 */
export const createGoogleAuthRouter = ({
  env,
  logger,
  client,
  sessions,
  requireAuth,
}: GoogleRouterDependencies): Router => {
  const sealer = createHandshakeSealer(env.JWT_SECRET);
  const service = createGoogleAuthService({ logger, sessions });
  const router = Router();

  const webUrl = (path: string, query: Record<string, string> = {}): string => {
    const url = new URL(path, env.WEB_APP_URL);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return url.toString();
  };

  const fail = (res: Response, reason: GoogleCallbackFailure): void => {
    clearHandshakeCookie(res, env);
    clearAuthCookies(res, env);
    res.redirect(302, webUrl('/login', { error: reason }));
  };

  // The add-password round trip starts from a signed-in account and ends back on the web app's page
  // for it: a failure there must not sign anybody out.
  const failAddPassword = (res: Response, reason: GoogleCallbackFailure): void => {
    clearHandshakeCookie(res, env);
    res.redirect(302, webUrl(ADD_PASSWORD_PATH, { error: reason }));
  };

  router.get('/', authRateLimit(env, 20, 15), async (_req, res) => {
    const handshake = createHandshake();
    setHandshakeCookie(res, env, await sealer.seal(handshake));
    res.set('Cache-Control', 'no-store');
    res.redirect(302, client.authorizationUrl(handshake));
  });

  // Proving Google again, on purpose, to be allowed to add a password. Needs a signed-in account;
  // the account's id is sealed into the handshake so the callback does not have to be told whose
  // round trip it is. Same rate limit as the sign-in start.
  router.get(
    '/add-password',
    authRateLimit(env, 20, 15),
    // A browser navigating here with a session that cannot be used (ended: 401, or the account got
    // suspended: 403) needs the sign-in page, not a JSON body.
    (req, res, next) =>
      requireAuth(req, res, (error?: unknown) => {
        if (error instanceof AppError && (error.statusCode === 401 || error.statusCode === 403)) {
          res.redirect(302, webUrl('/login'));
          return;
        }
        next(error);
      }),
    async (req, res) => {
      const handshake = { ...createHandshake(), addPasswordFor: currentUser(req).id };
      setHandshakeCookie(res, env, await sealer.seal(handshake));
      res.set('Cache-Control', 'no-store');
      res.redirect(302, client.authorizationUrl(handshake));
    },
  );

  router.get('/callback', authRateLimit(env, 20, 15), async (req, res) => {
    res.set('Cache-Control', 'no-store');

    // The handshake cookie is single-use, so any outcome below clears it.
    const handshake = await sealer.open(handshakeCookieOf(req));
    if (handshake === null) {
      fail(res, 'invalid_state');
      return;
    }
    const { addPasswordFor } = handshake;
    const failFlow = (reason: GoogleCallbackFailure): void =>
      addPasswordFor === undefined ? fail(res, reason) : failAddPassword(res, reason);

    if (queryString(req, 'error') !== undefined) {
      // The person declined at Google (or Google refused). Nothing to verify.
      failFlow('cancelled');
      return;
    }

    const code = queryString(req, 'code');
    if (code === undefined || !stateMatches(handshake.state, req.query['state'])) {
      failFlow('invalid_state');
      return;
    }

    try {
      const profile = await client.exchangeCode({
        code,
        codeVerifier: handshake.codeVerifier,
        nonce: handshake.nonce,
      });

      if (addPasswordFor !== undefined) {
        // Google was proven again for an account that is already signed in: no session is started,
        // only the grant that lets this browser add a password.
        const grant = await service.proveForPassword(profile, addPasswordFor, metaOf(req));
        clearHandshakeCookie(res, env);
        setGrantCookie(res, env, grant);
        res.redirect(302, webUrl(ADD_PASSWORD_PATH, { from: 'account' }));
        return;
      }

      const meta = metaOf(req);
      const { outcome, addPasswordGrant } = await service.signIn(profile, meta);

      clearHandshakeCookie(res, env);
      if (outcome.kind === 'two_factor') {
        // Google proved who this is; the account still owes its code, so no session yet.
        setChallengeCookie(res, env, outcome.challengeToken);
        res.redirect(302, webUrl('/login/2fa'));
        return;
      }
      // The browser may still hold a sign-in (the same account's or another's): it ends here, not in 30 days.
      await sessions.endPresentedSignIn(refreshCookieOf(req), meta);
      setAuthCookies(res, env, outcome.tokens);
      if (addPasswordGrant !== undefined) {
        // A brand-new account has no password: the site asks for one right after the registration.
        setGrantCookie(res, env, addPasswordGrant);
        res.redirect(302, webUrl(ADD_PASSWORD_PATH, { from: 'register' }));
        return;
      }
      res.redirect(302, webUrl('/'));
    } catch (error) {
      if (error instanceof GoogleAuthError) {
        logger.warn({ reason: error.reason }, 'Google token exchange failed');
        failFlow('google_failed');
        return;
      }
      if (error instanceof GoogleSignInError) {
        failFlow(error.reason);
        return;
      }
      logger.error({ err: error }, 'Unhandled error in Google callback');
      failFlow('server_error');
    }
  });

  return router;
};
