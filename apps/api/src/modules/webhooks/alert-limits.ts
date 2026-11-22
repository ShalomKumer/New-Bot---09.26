import type { Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { WebhookAlert } from '@app/shared';
import { isAllowlistedIp, subnetKeyOf } from './ip-allowlist.js';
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
 * address check refuses by passing an error on, and a limiter placed after it would never see those requests. An IPv6 address
 * counts as its /64 network, so a client that owns a whole network cannot get a new allowance with each address.
 * No `RateLimit` headers: the only caller is TradingView, which does not read them, and they would tell a stranger how much
 * is left.
 */
export const createRefusalLimiter = (limit: number, allowed: ReadonlySet<string>): RequestHandler =>
  rateLimit({
    windowMs: WEBHOOK_WINDOW_MS,
    limit,
    standardHeaders: false,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    skip: (req: Request) => isAllowlistedIp(allowed, req.ip),
    keyGenerator: (req: Request) => subnetKeyOf(req.ip),
    message: TOO_MANY,
  });

/**
 * Accepted alerts per strategy. It runs after the alert is authenticated, so it counts only alerts that are the strategy's own and a
 * stranger cannot use up its quota, nor learn from a 429 that a key exists. It still gives an alert back when the answer is an error
 * (the write failed), so a failure of ours does not use up a strategy's allowance. No `RateLimit` headers, as above.
 */
export const createKeyLimiter = (
  limit: number,
  onLimited: (strategyKey: string) => void = () => undefined,
): RequestHandler =>
  rateLimit({
    windowMs: WEBHOOK_WINDOW_MS,
    limit,
    standardHeaders: false,
    legacyHeaders: false,
    skipFailedRequests: true,
    keyGenerator: (req: Request) => (req.body as WebhookAlert).key,
    // A real alert over the limit is lost (TradingView does not send it again): it is at least written down.
    handler: (req, res) => {
      onLimited((req.body as WebhookAlert).key);
      res.status(429).json(TOO_MANY);
    },
  });
