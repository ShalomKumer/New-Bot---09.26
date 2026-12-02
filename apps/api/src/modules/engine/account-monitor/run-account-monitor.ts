import { exchangeIdSchema, exchangeNetworkSchema } from '@app/shared';
import type { ExchangeAdapter, ExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import type { Logger } from '../../../platform/logger.js';
import type { AuditService } from '../../audit/audit.service.js';
import {
  isAnswering,
  marketKey,
  readHealth,
  type Market,
} from '../../exchange-health/exchange-health.js';
import { loadKeyedCredentials } from '../execution/load-credentials.js';
import {
  pauseForRejectedKey,
  type KeyRejectedNotice,
} from '../execution/pause-for-rejected-key.js';
import { createMarketReporter } from '../outage/market-reporter.js';
import { checkAccountKey } from './check-account-key.js';
import { claimDueAccount } from './claim-due-account.js';

/** Everything one step of the account monitor needs. The clock is injected so a test can let time pass. */
export interface AccountMonitorDependencies {
  readonly adapters: ExchangeAdapterRegistry<ExchangeAdapter>;
  readonly encryptionKey: Buffer;
  readonly logger: Logger;
  readonly audit: AuditService;
  readonly now: () => Date;
  /** Tells a bot's owner that the bot was stopped because the exchange refused its key. Never rejects. */
  readonly notifyKeyRejected: KeyRejectedNotice;
}

/** What one step did: it asked the exchange about one bot's key (`checked`), or found nothing due. */
export interface AccountMonitorResult {
  readonly checked: boolean;
}

/** Every market this deployment has an adapter for and that answers: a bot of another market is not asked about, and neither is one whose exchange is down. */
const answeringMarkets = async (
  adapters: ExchangeAdapterRegistry<ExchangeAdapter>,
): Promise<Market[]> => {
  const health = await readHealth();
  return exchangeIdSchema.options.flatMap((exchange) =>
    exchangeNetworkSchema.options
      .filter((network) => adapters.resolve(exchange, network) !== undefined)
      .filter((network) => isAnswering(health.get(marketKey({ exchange, network }))))
      .map((network) => ({ exchange, network })),
  );
};

/**
 * One step of the account monitor (docs/engine.md, "The account monitor"): takes the one running bot whose check is longest overdue, asks its
 * exchange whether its key still works, and acts on the answer:
 * - a clear refusal stops the bot (`pauseForRejectedKey`: paused for `key_rejected`, audited, its owner told);
 * - an exchange that did not answer is told to its market (so a ban or a wait it asked for is kept by every part of the engine, this one
 *   included) and the bot is asked about again at its next turn, an hour on;
 * - anything else changes nothing: an answer we cannot read is not a key that was rejected.
 *
 * One bot a step, so a slow exchange costs one wait, and it runs in a loop of its own - signals and orders never wait for a check.
 */
export const runAccountMonitor = async (
  deps: AccountMonitorDependencies,
): Promise<AccountMonitorResult> => {
  const due = await claimDueAccount({
    markets: await answeringMarkets(deps.adapters),
    now: deps.now(),
  });
  if (due === null) return { checked: false };

  const adapter = deps.adapters.resolve(due.exchange, due.network);
  if (adapter === undefined) return { checked: false };
  const keyed = await loadKeyedCredentials({
    connectionId: due.connectionId,
    encryptionKey: deps.encryptionKey,
  });
  if (keyed === null) {
    // Our fault, not the exchange's: the key will not open, which says nothing about the key. Never a reason to stop a bot.
    deps.logger.error(
      { connectionId: due.connectionId.toString() },
      'A bot key could not be opened for its check',
    );
    return { checked: true };
  }

  const check = await checkAccountKey({
    adapter,
    credentials: keyed.credentials,
    network: due.network,
    exchangeUid: due.exchangeUid,
  });

  if (check.kind === 'refused') {
    await pauseForRejectedKey({
      target: {
        connectionId: due.connectionId,
        network: due.network,
        exchangeUid: due.exchangeUid,
        keyIv: keyed.keyIv,
      },
      reason: check.reason,
      source: 'monitor',
      audit: deps.audit,
      logger: deps.logger,
      now: deps.now,
      notify: deps.notifyKeyRejected,
    });
  } else if (check.kind === 'unclear') {
    if (check.unreachable) {
      await createMarketReporter({
        market: { exchange: due.exchange, network: due.network },
        logger: deps.logger,
        now: deps.now,
      }).failed(check.retryAfterMs);
    } else {
      deps.logger.warn(
        { connectionId: due.connectionId.toString() },
        'A key check gave an answer that could not be read',
      );
    }
  }
  return { checked: true };
};
