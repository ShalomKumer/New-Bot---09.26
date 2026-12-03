import type { Logger } from '../../platform/logger.js';
import { BotModel } from '../bots/bot.model.js';
import { enqueueMails } from '../mail-outbox/enqueue-mail.js';
import type { MailRequest } from '../mail-outbox/outbox-kinds.js';
import { UserModel } from '../users/user.model.js';
import { isMailedReason } from './alert-refused-email.js';
import type { WebhookRefusal } from './webhook-refusal.js';

/** At most one mail per strategy in this long. */
export const REFUSAL_MAIL_INTERVAL_MS = 60 * 60 * 1000;

export interface RefusalNotifier {
  /**
   * Tells every active admin that an alert for a strategy was refused. Fire and forget: it never rejects and the alert's answer does
   * not wait for it. It does nothing for a refusal that is not about an existing strategy, and for one that comes too soon after the
   * last mail about the same strategy.
   */
  refused(refusal: WebhookRefusal): Promise<void>;
}

export interface RefusalNotifierDependencies {
  readonly logger: Logger;
  /** The clock; tests move it. */
  readonly now?: () => Date;
}

/**
 * Builds the notifier of refused alerts: an hourly throttle claimed in one atomic update, then one mail per active admin put in the outbox
 * (docs/engine.md, ADR-8) - the worker sends it, with retries, and the letter is built then from the admin's account as it is then. The throttle
 * stays here, in the API: it decides WHETHER there is an event, the outbox only carries it.
 */
export const createRefusalNotifier = ({
  logger,
  now = () => new Date(),
}: RefusalNotifierDependencies): RefusalNotifier => {
  return {
    refused: async (refusal) => {
      try {
        const key = refusal.strategy?.key;
        if (key === undefined || !isMailedReason(refusal.reason)) return;

        const at = now();
        // Found by its key and claimed in the same write: the one that moves `lastRefusalAlertAt` forward is the one that mails, so
        // two refusals at once (or two servers) cannot both send. A strategy that does not exist matches nothing.
        const strategy = await BotModel.findOneAndUpdate(
          {
            key,
            $or: [
              { lastRefusalAlertAt: { $exists: false } },
              { lastRefusalAlertAt: null },
              { lastRefusalAlertAt: { $lte: new Date(at.getTime() - REFUSAL_MAIL_INTERVAL_MS) } },
            ],
          },
          { $set: { lastRefusalAlertAt: at } },
          { projection: { name: 1 } },
        );
        if (strategy === null) return;

        const admins = await UserModel.find({
          role: 'admin',
          status: 'active',
          emailVerified: true,
        })
          .select('_id')
          .lean();
        const reason = refusal.reason;
        const requests = admins.map((admin): MailRequest => ({
          kind: 'alert_refused',
          userId: admin._id,
          strategyId: strategy._id,
          strategyName: strategy.name,
          reason,
          occurredAt: at,
        }));
        await enqueueMails(requests, { logger, now });
      } catch (error) {
        logger.error(
          { error: error instanceof Error ? error.name : 'unknown' },
          'Could not queue the refused-alert emails',
        );
      }
    },
  };
};
