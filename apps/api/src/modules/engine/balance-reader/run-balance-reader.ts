import type { ExchangeAdapter, ExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import { BotModel } from '../../../platform/db/models.js';
import type { Logger } from '../../../platform/logger.js';
import { answeringMarkets } from '../../exchange-health/answering-markets.js';
import { loadKeyedCredentials } from '../execution/load-credentials.js';
import { createMarketReporter } from '../outage/market-reporter.js';
import { claimDueBalance } from './claim-due-balance.js';
import { readBotBalance } from './read-bot-balance.js';
import { storeFailure, storeReading } from './write-balance.js';

/** Everything one step of the balance reader needs. The clock is injected so a test can let time pass. */
export interface BalanceReaderDependencies {
  readonly adapters: ExchangeAdapterRegistry<ExchangeAdapter>;
  readonly encryptionKey: Buffer;
  readonly logger: Logger;
  readonly now: () => Date;
}

/** What one step did: it took a bot to read (`taken`, whether or not the reading worked), or found nothing due. */
export interface BalanceReaderResult {
  readonly taken: boolean;
}

/**
 * One step of the balance reader (docs/engine.md, ADR-13): takes the one running bot whose reading is longest due, asks its exchange how much of
 * the coin it buys with is free in its sub-account, and stores the amount with the time of the request. A bot is due after an order of it ended
 * (`markBalanceDue`, `settle-placed.ts`) and once a day after its last reading; one whose reading failed is tried again an hour later.
 * It only reads: it places nothing and stops no bot, and a key the exchange refuses is the account monitor's to judge. An exchange that did not
 * answer is told to its market, so a ban or a wait it asked for is kept by every part of the engine.
 *
 * One bot a step, in a loop of its own, so a slow exchange costs one wait and signals and orders never wait for a reading.
 */
export const runBalanceReader = async (
  deps: BalanceReaderDependencies,
): Promise<BalanceReaderResult> => {
  const due = await claimDueBalance({
    markets: await answeringMarkets(deps.adapters),
    now: deps.now(),
  });
  if (due === null) return { taken: false };

  const failed = (): Promise<void> => storeFailure(due, deps.now());
  const adapter = deps.adapters.resolve(due.exchange, due.network);
  if (adapter === undefined) return { taken: true };

  const keyed = await loadKeyedCredentials({
    connectionId: due.connectionId,
    encryptionKey: deps.encryptionKey,
  });
  if (keyed === null) {
    // Our fault, not the exchange's: the key will not open. Nothing is asked of the exchange.
    deps.logger.error(
      { connectionId: due.connectionId.toString() },
      'A bot key could not be opened for a balance reading',
    );
    await failed();
    return { taken: true };
  }

  const strategy = await BotModel.findById(due.strategyId).select('symbol').lean();
  if (strategy === null) {
    deps.logger.warn(
      { connectionId: due.connectionId.toString() },
      'A bot has no strategy to read a balance for',
    );
    await failed();
    return { taken: true };
  }

  const read = await readBotBalance({
    adapter,
    credentials: keyed.credentials,
    symbol: strategy.symbol,
  });
  if (read.kind === 'read') {
    await storeReading(due, read);
    return { taken: true };
  }

  if (read.unreachable) {
    await createMarketReporter({
      market: { exchange: due.exchange, network: due.network },
      logger: deps.logger,
      now: deps.now,
    }).failed(read.retryAfterMs);
  } else {
    deps.logger.warn(
      { connectionId: due.connectionId.toString() },
      'A balance reading gave an answer that could not be used',
    );
  }
  await failed();
  return { taken: true };
};
