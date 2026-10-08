import { Router, type Request, type Response } from 'express';
import type { Env } from '../../../platform/env.js';
import type { Logger } from '../../../platform/logger.js';
import type { SessionIssuer } from '../auth.service.js';
import { clearAuthCookies, setAuthCookies, setChallengeCookie } from '../cookies.js';
import { authRateLimit } from '../rate-limit.js';
import { metaOf } from '../request-meta.js';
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
  | 'account_suspended'
  | 'server_error';

export interface GoogleRouterDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly client: GoogleOAuthClient;
  readonly sessions: SessionIssuer;
}

const queryString = (req: Request, key: string): string | undefined => {
  const value = req.query[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

const handshakeCookieOf = (req: Request): string | undefined =>
  (req.cookies as Record<string, string | undefined> | undefined)?.[HANDSHAKE_COOKIE];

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
}: GoogleRouterDependencies): Router => {
  const sealer = createHandshakeSealer(env.JWT_SECRET);
  const service = createGoogleAuthService({ logger, sessions });
  const router = Router();

  const webUrl = (path: string, error?: GoogleCallbackFailure): string => {
    const url = new URL(path, env.WEB_APP_URL);
    if (error !== undefined) url.searchParams.set('error', error);
    return url.toString();
  };

  const fail = (res: Response, reason: GoogleCallbackFailure): void => {
    clearHandshakeCookie(res, env);
    clearAuthCookies(res, env);
    res.redirect(302, webUrl('/login', reason));
  };

  router.get('/', authRateLimit(env, 20, 15), async (_req, res) => {
    const handshake = createHandshake();
    setHandshakeCookie(res, env, await sealer.seal(handshake));
    res.set('Cache-Control', 'no-store');
    res.redirect(302, client.authorizationUrl(handshake));
  });

  router.get('/callback', authRateLimit(env, 20, 15), async (req, res) => {
    res.set('Cache-Control', 'no-store');

    // The handshake cookie is single-use, so any outcome below clears it.
    const handshake = await sealer.open(handshakeCookieOf(req));
    if (handshake === null) {
      fail(res, 'invalid_state');
      return;
    }

    if (queryString(req, 'error') !== undefined) {
      // The person declined at Google (or Google refused). Nothing to verify.
      fail(res, 'cancelled');
      return;
    }

    const code = queryString(req, 'code');
    if (code === undefined || !stateMatches(handshake.state, req.query['state'])) {
      fail(res, 'invalid_state');
      return;
    }

    try {
      const profile = await client.exchangeCode({
        code,
        codeVerifier: handshake.codeVerifier,
        nonce: handshake.nonce,
      });
      const outcome = await service.signIn(profile, metaOf(req));

      clearHandshakeCookie(res, env);
      if (outcome.kind === 'two_factor') {
        // Google proved who this is; the account still owes its code, so no session yet.
        setChallengeCookie(res, env, outcome.challengeToken);
        res.redirect(302, webUrl('/login/2fa'));
        return;
      }
      setAuthCookies(res, env, outcome.tokens);
      res.redirect(302, webUrl('/'));
    } catch (error) {
      if (error instanceof GoogleAuthError) {
        logger.warn({ reason: error.reason }, 'Google token exchange failed');
        fail(res, 'google_failed');
        return;
      }
      if (error instanceof GoogleSignInError) {
        fail(res, error.reason);
        return;
      }
      logger.error({ err: error }, 'Unhandled error in Google callback');
      fail(res, 'server_error');
    }
  });

  return router;
};
