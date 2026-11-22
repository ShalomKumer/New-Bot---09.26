import type { ErrorRequestHandler } from 'express';
import type { Logger } from '../../platform/logger.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import type { AuditService } from '../audit/audit.service.js';
import { WebhookRefusal } from './webhook-refusal.js';

export interface RefusalRecorderDependencies {
  readonly logger: Logger;
  readonly audit: AuditService;
  /** Told after the record is made, for the operator's mail (it never rejects, and the answer does not wait for it). */
  readonly onRefused?: (refusal: WebhookRefusal) => void;
}

/**
 * Writes down every refused alert, then passes it on to the app's error handler, which gives it the one answer.
 * The record holds the reason (from the closed list), the address and the browser string, the strategy when it was found - and
 * never the body, which holds the secret. The audit write is fire and forget: the security log is never the reason an
 * alert is slow, and a failed write is logged by the audit service itself.
 */
export const createRefusalRecorder =
  ({ logger, audit, onRefused }: RefusalRecorderDependencies): ErrorRequestHandler =>
  (error, req, _res, next) => {
    if (error instanceof WebhookRefusal) {
      const { ip, userAgent } = metaOf(req);
      logger.info({ reason: error.reason, botId: error.strategy?.id }, 'Webhook alert refused');
      audit.record({
        action: 'webhook.refused',
        outcome: 'failure',
        ip,
        userAgent,
        ...(error.strategy?.id !== undefined
          ? { targetType: 'bot', targetId: error.strategy.id }
          : {}),
        metadata: { reason: error.reason },
      });
      onRefused?.(error);
    }
    next(error);
  };
