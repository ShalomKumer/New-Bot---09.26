import { OUTAGE_RUN_BY_ITSELF_WITHIN_MS, type ExchangeId, type ExchangeNetwork } from '@app/shared';
import {
  ExchangeAdapterError,
  type ExchangeAdapter,
  type ExchangeAdapterRegistry,
} from '../../../exchanges/adapter.js';
import { OrderModel } from '../../../platform/db/models.js';
import {
  claimProbe,
  healthOf,
  probeAnswered,
  probeFailed,
  readHealth,
  type HealthRow,
  type Market,
} from '../../exchange-health/exchange-health.js';
import { RECOVERY_BATCH } from '../engine.constants.js';
import { disposeAged, type DisposeContext } from './dispose-waiting.js';
import { recoverMarket } from './recover-market.js';
import { isSet } from '../../../platform/is-set.js';

export interface OutageDependencies extends DisposeContext {
  readonly adapters: ExchangeAdapterRegistry<ExchangeAdapter>;
}

const marketOf = (row: HealthRow): Market => ({
  exchange: row.exchange as ExchangeId,
  network: row.network as ExchangeNetwork,
});

/** While a market is `down`, the orders whose alert is 24 hours old or more are handed to their owners. */
const holdAged = async (row: HealthRow, ctx: OutageDependencies): Promise<void> => {
  const aged = await OrderModel.find({
    ...marketOf(row),
    status: 'pending',
    signalReceivedAt: { $lte: new Date(ctx.now().getTime() - OUTAGE_RUN_BY_ITSELF_WITHIN_MS) },
  })
    .sort({ signalReceivedAt: 1 })
    .limit(RECOVERY_BATCH)
    .lean();
  for (const order of aged) await disposeAged(order, row, ctx);
};

/** The one check of a market that does not answer, when it is due: this worker takes it, asks, and writes what came back. */
const probe = async (
  row: HealthRow,
  adapter: ExchangeAdapter,
  ctx: OutageDependencies,
): Promise<void> => {
  const now = ctx.now();
  if (!isSet(row.nextTryAt) || row.nextTryAt > now) return;
  if (!(await claimProbe(row, now))) return;
  try {
    await adapter.checkAvailability();
  } catch (error) {
    const retryAfterMs = error instanceof ExchangeAdapterError ? error.retryAfterMs : undefined;
    await probeFailed({ row, retryAfterMs, now: ctx.now() });
    const after = await healthOf(marketOf(row));
    if (row.state === 'retrying' && after?.state === 'down') {
      ctx.logger.warn(marketOf(row), 'An exchange is down: what waits for it did not happen');
    }
    return;
  }
  await probeAnswered(row, ctx.now());
};

/**
 * The part of a tick that is about markets that do not answer (docs/engine.md, ADR-7): for each of them, the aged orders of a `down` one are
 * handed to their owners, the due check is made, and one that answered is recovered. A market this deployment has no adapter for is left alone.
 * A failure of one market is logged by its error's name only and does not stop the others.
 */
export const runOutageStage = async (ctx: OutageDependencies): Promise<void> => {
  for (const row of (await readHealth()).values()) {
    if (row.state === 'up') continue;
    const market = marketOf(row);
    const adapter = ctx.adapters.resolve(market.exchange, market.network);
    if (adapter === undefined) continue;
    try {
      if (row.state === 'down') await holdAged(row, ctx);
      if (row.state !== 'recovering') await probe(row, adapter, ctx);
      const current = await healthOf(market);
      if (current !== null && current.state === 'recovering') await recoverMarket(current, ctx);
    } catch (error) {
      ctx.logger.error(
        { ...market, error: error instanceof Error ? error.name : 'unknown' },
        'The outage step of a market failed',
      );
    }
  }
};
