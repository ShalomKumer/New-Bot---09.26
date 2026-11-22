import { Router, type RequestHandler } from 'express';
import type { WebhookAlert } from '@app/shared';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import type { AuditService } from '../audit/audit.service.js';
import { createAlertBodyParser } from './alert-body.js';
import { createKeyLimiter, createRefusalLimiter, type WebhookLimits } from './alert-limits.js';
import { validateAlert } from './alert-validation.js';
import { allowedWebhookIps, createIpAllowlist } from './ip-allowlist.js';
import { createRefusalRecorder } from './refusal-recorder.js';
import { ALERTS_PER_KEY_PER_WINDOW, REFUSALS_PER_IP_PER_WINDOW } from './webhook.constants.js';
import type { WebhookRefusal } from './webhook-refusal.js';
import type { AuthenticatedAlert, WebhookService } from './webhook.service.js';

export interface WebhookRouterDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly service: WebhookService;
  readonly audit: AuditService;
  /** The two limits; the defaults are the decided ones, a test passes small ones. */
  readonly limits?: WebhookLimits;
  /** Told of every refusal after it is recorded (the operator's mail). */
  readonly onRefused?: (refusal: WebhookRefusal) => void;
}

const DEFAULT_LIMITS: WebhookLimits = {
  alertsPerKey: ALERTS_PER_KEY_PER_WINDOW,
  refusalsPerIp: REFUSALS_PER_IP_PER_WINDOW,
};

/**
 * Mounted at `/api/webhooks`, BEFORE the app's global limiter and body parser: the route has its own limits (per strategy,
 * not per address) and its own parser. No session, no cookie, no browser: TradingView's servers call it.
 *
 * The order is the design: the refusal limiter first (it must see what the later steps refuse), then the address check (before
 * any body is read), then the body, then its shape, then the authentication of the alert (the strategy, its secret, its state, its
 * pair and its clock), then the per-strategy limit, and only then the write. The limit comes AFTER the authentication on purpose: it
 * counts alerts that are the strategy's own, so a stranger who knows a key (it is not secret) can neither use up its quota nor learn
 * from a 429 that the key exists. Anything refused is recorded and answered the same way.
 */
export const createWebhookRouter = ({
  env,
  logger,
  service,
  audit,
  limits = DEFAULT_LIMITS,
  onRefused,
}: WebhookRouterDependencies): Router => {
  const router = Router();
  const allowed = allowedWebhookIps(env);

  /** Authenticates the alert and keeps the result for the steps after it. */
  const authenticate: RequestHandler = async (req, res, next) => {
    res.locals['authenticated'] = await service.authenticate(req.body as WebhookAlert);
    next();
  };

  router.post(
    '/tradingview',
    createRefusalLimiter(limits.refusalsPerIp, allowed),
    createIpAllowlist(allowed),
    createAlertBodyParser(),
    validateAlert,
    authenticate,
    createKeyLimiter(limits.alertsPerKey, (strategyKey) =>
      logger.warn({ strategyKey }, 'A webhook alert was dropped by the per-strategy limit'),
    ),
    async (_req, res) => {
      await service.record(res.locals['authenticated'] as AuthenticatedAlert);
      // The same answer for a recorded alert and for a duplicate: TradingView must not send either again.
      res.status(200).json({ ok: true });
    },
  );

  router.use(
    createRefusalRecorder({ logger, audit, ...(onRefused !== undefined ? { onRefused } : {}) }),
  );
  return router;
};
