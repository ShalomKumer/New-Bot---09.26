import { rateLimit } from 'express-rate-limit';
import type { Env } from '../../../platform/env.js';
import { currentUser } from '../../../platform/http/request-helpers.js';

/**
 * Per-route limits on top of the global one. Keyed by IP, so they slow down a
 * single attacker; the per-account lockout in the service handles attackers
 * who rotate addresses. Effectively disabled under test so suites stay
 * deterministic - lockout behaviour is what the tests exercise instead.
 */
export const authRateLimit = (env: Env, limit: number, windowMinutes: number) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 100_000 : limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' } },
  });

/**
 * A limit per SIGNED-IN PERSON, for what makes the site ask the exchange with somebody's key (starting a bot, replacing a key, asking about a
 * new account, moving a bot): the count is the account's, not the address's, so an account cannot burn the site's request weight at the exchange -
 * a refusal there (429, and a ban at 418) would also hit every order of every bot. It goes AFTER `requireAuth`, which is what puts the person on
 * the request. Like the others it counts in this process's memory (docs/deploy.md: one instance), and it is effectively off under test.
 */
export const userRateLimit = (env: Env, limit: number, windowMinutes: number) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 100_000 : limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // The account's id, never the address: a person on two networks is one person, and two people behind one address are two.
    keyGenerator: (req) => currentUser(req).id,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' } },
  });
