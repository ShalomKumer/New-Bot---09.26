import type { Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { WebhookAlert } from '@app/shared';
import { isAllowlistedIp } from './ip-allowlist.js';
import { WEBHOOK_WINDOW_MS } from './webhook.constants.js';

/** The two limits of the webhook, in requests per window. Injected, so a test can use small ones. */
export interface WebhookLimits {
  readonly alertsPerKey: number;
  readonly refusalsPerIp: number;
}

const TOO_MANY = { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' } };

/**
 * Refusals per address, for an address that is not TradingView's. It counts only what was refused (a request that
 * succeeds is given back), and an address on the allowlist is never counted: TradingView's four addresses carry every
 * strategy, and one strategy with a wrong message must not lock the others' signals out. It goes FIRST in the route: the
 * address check refuses by passing an error on, and a limiter placed after it would never see those requests.
 */
export const createRefusalLimiter = (limit: number, allowed: ReadonlySet<string>): RequestHandler =>
  rateLimit({
    windowMs: WEBHOOK_WINDOW_MS,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    skip: (req: Request) => isAllowlistedIp(allowed, req.ip),
    message: TOO_MANY,
  });

/**
 * Accepted alerts per strategy. It runs after the body is validated and counts the alert as it comes, then gives it
 * back if the answer is a refusal: a stranger who knows a key (it is not secret) cannot use up the strategy's quota with
 * alerts that fail.
 */
export const createKeyLimiter = (limit: number): RequestHandler =>
  rateLimit({
    windowMs: WEBHOOK_WINDOW_MS,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipFailedRequests: true,
    keyGenerator: (req: Request) => (req.body as WebhookAlert).key,
    message: TOO_MANY,
  });
