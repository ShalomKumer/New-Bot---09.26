import type { Types } from 'mongoose';
import {
  botAcceptsSignals,
  checkAlertFreshness,
  type BotStatus,
  type WebhookAlert,
} from '@app/shared';
import { decryptSecret, loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { webhookSecretContext } from '../bots/bot.helpers.js';
import { BotModel } from '../bots/bot.model.js';
import { alertNamesStrategyPair } from './alert-ticker.js';
import { secretsMatch, spendComparison } from './secret-check.js';
import { recordSignal } from './signal-writer.js';
import { WebhookRefusal } from './webhook-refusal.js';

/** An alert that has passed every check and whose strategy is known: the one thing that may be recorded. */
export interface AuthenticatedAlert {
  readonly strategy: { readonly _id: Types.ObjectId; readonly symbol: string };
  readonly alert: WebhookAlert;
  /** When the site received it: the time the signal is written with, and the one the freshness check used. */
  readonly receivedAt: Date;
}

export interface WebhookService {
  /**
   * Checks an alert that already has the right shape: the strategy exists, the secret is its own, it is `active`, the pair is its own
   * and the alert's time is fresh. Throws a `WebhookRefusal` for anything else. It writes nothing - so the per-strategy limit, which
   * runs between this and `record`, counts only alerts that were authenticated and cannot be used up by one that was not.
   */
  authenticate(alert: WebhookAlert): Promise<AuthenticatedAlert>;
  /**
   * Records an authenticated alert as one `pending` signal and nothing else (no exchange call, no fan-out: the worker does those).
   * Resolves `recorded`, or `duplicate` for an alert that was already written - answered like a success, so TradingView does not
   * send it again.
   */
  record(authenticated: AuthenticatedAlert): Promise<'recorded' | 'duplicate'>;
}

export interface WebhookServiceDependencies {
  readonly env: Env;
  readonly logger: Logger;
  /** The clock; tests move it. */
  readonly now?: () => Date;
}

/** Builds the webhook's service: find the strategy, check the secret, the status, the pair and the clock; then record. */
export const createWebhookService = ({
  env,
  logger,
  now = () => new Date(),
}: WebhookServiceDependencies): WebhookService => {
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);

  return {
    authenticate: async (alert) => {
      const strategy = await BotModel.findOne({ key: alert.key }).select('+webhookSecretEncrypted');
      if (strategy === null) {
        spendComparison(alert.secret);
        throw new WebhookRefusal('unknown_strategy');
      }
      // From here on the refusal names a strategy that exists (the operator is told; the caller is not).
      const named = { key: alert.key, id: strategy._id.toString() };

      let expected: string;
      try {
        const { iv, ciphertext, tag } = strategy.webhookSecretEncrypted;
        expected = decryptSecret(
          encryptionKey,
          { v: 1, iv, ciphertext, tag },
          webhookSecretContext(named.id),
        );
      } catch {
        // A secret that cannot be opened is our fault, not the caller's - but the caller is told nothing different.
        logger.error(
          { botId: named.id },
          'The webhook secret of a strategy could not be decrypted',
        );
        throw new WebhookRefusal('wrong_secret', named);
      }
      if (!secretsMatch(alert.secret, expected)) throw new WebhookRefusal('wrong_secret', named);

      if (!botAcceptsSignals(strategy.status as BotStatus)) {
        throw new WebhookRefusal('strategy_not_active', named);
      }
      if (!alertNamesStrategyPair(alert.ticker, strategy.symbol)) {
        throw new WebhookRefusal('symbol_mismatch', named);
      }

      const receivedAt = now();
      const freshness = checkAlertFreshness(new Date(alert.time), receivedAt);
      if (freshness !== 'ok') throw new WebhookRefusal(freshness, named);

      return { strategy: { _id: strategy._id, symbol: strategy.symbol }, alert, receivedAt };
    },

    record: ({ strategy, alert, receivedAt }) => recordSignal(strategy, alert, receivedAt),
  };
};
