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
import { secretsMatch, spendComparison } from './secret-check.js';
import { recordSignal } from './signal-writer.js';
import { WebhookRefusal } from './webhook-refusal.js';

export interface WebhookService {
  /**
   * Checks an alert that already has the right shape and records it as one `pending` signal. Resolves `recorded` or
   * `duplicate` (both are answered as a success); throws a `WebhookRefusal` for anything else. It never calls the exchange.
   */
  receive(alert: WebhookAlert): Promise<'recorded' | 'duplicate'>;
}

export interface WebhookServiceDependencies {
  readonly env: Env;
  readonly logger: Logger;
  /** The clock; tests move it. */
  readonly now?: () => Date;
}

/** Builds the webhook's service: find the strategy, check the secret, the status, the pair and the clock, then record. */
export const createWebhookService = ({
  env,
  logger,
  now = () => new Date(),
}: WebhookServiceDependencies): WebhookService => {
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);

  return {
    receive: async (alert) => {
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
      if (alert.ticker !== strategy.symbol) throw new WebhookRefusal('symbol_mismatch', named);

      const receivedAt = now();
      const freshness = checkAlertFreshness(new Date(alert.time), receivedAt);
      if (freshness !== 'ok') throw new WebhookRefusal(freshness, named);

      return recordSignal(strategy, alert, receivedAt);
    },
  };
};
