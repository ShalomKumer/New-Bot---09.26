import { rateLimit } from 'express-rate-limit';
import type { Env } from '../../../platform/env.js';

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
