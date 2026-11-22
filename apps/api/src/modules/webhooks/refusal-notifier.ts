import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import type { LetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import { BotModel } from '../bots/bot.model.js';
import { UserModel } from '../users/user.model.js';
import { alertRefusedEmail, isMailedReason } from './alert-refused-email.js';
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
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  /** The clock; tests move it. */
  readonly now?: () => Date;
}

/** Builds the notifier of refused alerts: an hourly throttle claimed in one atomic update, then one mail per active admin. */
export const createRefusalNotifier = ({
  env,
  logger,
  mailer,
  now = () => new Date(),
}: RefusalNotifierDependencies): RefusalNotifier => {
  /** Always our own web app - never a host taken from a request. */
  const auditUrl = `${env.WEB_APP_URL.replace(/\/+$/, '')}/admin/audit`;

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
        }).select('email displayName');
        let failed = 0;
        let firstFailure = '';
        for (const admin of admins) {
          try {
            await mailer.send(
              alertRefusedEmail(admin, strategy.name, refusal.reason, auditUrl, at),
            );
          } catch (error) {
            failed += 1;
            // Only the kind of failure: a provider error can quote the address.
            if (firstFailure === '') firstFailure = error instanceof Error ? error.name : 'unknown';
          }
        }
        if (failed > 0) {
          logger.error(
            { botId: strategy._id.toString(), failed, total: admins.length, reason: firstFailure },
            'Some refused-alert emails could not be sent',
          );
        }
      } catch (error) {
        logger.error({ err: error }, 'Could not send the refused-alert emails');
      }
    },
  };
};
