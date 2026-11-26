import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import type { Types } from 'mongoose';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import {
  OUTAGE_SAME_SERIES_WITHIN_MS,
  PROBE_CLAIM_MS,
  UNWATCHED_AFTER_MS,
} from '../engine/engine.constants.js';
import { ExchangeHealthModel, type ExchangeHealth } from './exchange-health.model.js';
import { nextSeriesStep, type SeriesStep } from './outage-schedule.js';
import { isSet } from '../../platform/is-set.js';

/** One exchange on one network. */
export interface Market {
  readonly exchange: ExchangeId;
  readonly network: ExchangeNetwork;
}

/** A market's row as read (a plain object with its id). */
export type HealthRow = ExchangeHealth & { _id: Types.ObjectId };

/** The key a market has in a map. */
export const marketKey = ({ exchange, network }: Market): string => `${exchange}:${network}`;

/** How many times a write that lost a race to another writer is decided again. */
const MAX_ROUNDS = 5;

/** Every market's row, by key. A market with no row answers. */
export const readHealth = async (): Promise<ReadonlyMap<string, HealthRow>> => {
  const rows = await ExchangeHealthModel.find({}).lean();
  return new Map(
    rows.map((row) => [
      marketKey({
        exchange: row.exchange as ExchangeId,
        network: row.network as ExchangeNetwork,
      }),
      row,
    ]),
  );
};

/** The row of one market, or null when it was never written (the market answers). */
export const healthOf = (market: Market): Promise<HealthRow | null> =>
  ExchangeHealthModel.findOne({ exchange: market.exchange, network: market.network }).lean();

/** Whether orders of a market with this row go out. */
export const isAnswering = (row: Pick<ExchangeHealth, 'state'> | null | undefined): boolean =>
  !isSet(row) || row.state === 'up';

/** Whether a market is in a series that reached `down` and is not over: the action a person asks for now would only wait. */
export const isInDownSeries = (
  row: Pick<ExchangeHealth, 'state' | 'downSince'> | null | undefined,
): boolean => !isAnswering(row) && isSet(row?.downSince);

/** Makes sure the market has a row, so every change to it can be a compare-and-set. */
const ensureRow = async (market: Market): Promise<HealthRow> => {
  const existing = await healthOf(market);
  if (existing !== null) return existing;
  try {
    await ExchangeHealthModel.create({ exchange: market.exchange, network: market.network });
  } catch (error) {
    // Another writer made it in the same moment.
    if (!isDuplicateKeyError(error)) throw error;
  }
  const made = await healthOf(market);
  if (made === null) throw new Error('The health row of a market could not be made');
  return made;
};

/** The fields a series step writes. */
const stepFields = (step: SeriesStep): Record<string, unknown> => ({
  state: step.state,
  nextTryAt: step.nextTryAt,
  ...(step.state === 'down' ? { downSince: step.downSince } : {}),
});

/** Writes the row only while it is still in the state it was read in. */
const compareAndSet = async (
  row: HealthRow,
  set: Record<string, unknown>,
  unset: readonly string[] = [],
): Promise<boolean> => {
  const result = await ExchangeHealthModel.updateOne(
    { _id: row._id, state: row.state, tries: row.tries },
    {
      $set: set,
      ...(unset.length === 0
        ? {}
        : { $unset: Object.fromEntries(unset.map((field) => [field, 1])) }),
    },
  );
  return result.modifiedCount === 1;
};

/** What reporting a failure did: whether it OPENED or CARRIED ON a series (the market was answering when this step failed). */
export interface OutageReport {
  readonly countsAgainstOrder: boolean;
  /** The row's state after the report. */
  readonly state: ExchangeHealth['state'];
}

/**
 * A step found the exchange not answering. While the market answers, this starts a series (or carries on the one that just ended, when the exchange
 * answered the check but took no order since). While it is already in a series the step was in flight: only a longer wait the exchange asked for
 * is kept. Every write is a compare-and-set, so two workers that report at once make one series.
 */
export const reportOutage = async ({
  market,
  retryAfterMs,
  now,
}: {
  market: Market;
  retryAfterMs?: number | undefined;
  now: Date;
}): Promise<OutageReport> => {
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const row = await ensureRow(market);
    if (row.state !== 'up') {
      if (retryAfterMs !== undefined && isSet(row.nextTryAt)) {
        const asked = new Date(now.getTime() + retryAfterMs);
        if (asked > row.nextTryAt) await compareAndSet(row, { nextTryAt: asked });
      }
      return { countsAgainstOrder: false, state: row.state };
    }

    const carriesOn =
      isSet(row.startedAt) &&
      isSet(row.recoveredAt) &&
      now.getTime() - row.recoveredAt.getTime() < OUTAGE_SAME_SERIES_WITHIN_MS;
    const tries = carriesOn ? row.tries + 1 : 1;
    const downSince = carriesOn ? row.downSince : undefined;
    const step = nextSeriesStep({ tries, downSince, retryAfterMs, now });
    const written = await compareAndSet(
      row,
      { ...stepFields(step), tries, startedAt: carriesOn ? row.startedAt : now },
      [
        'recoveredAt',
        'recoveringSince',
        ...(carriesOn ? [] : ['unwatched']),
        ...(!carriesOn && step.state !== 'down' ? ['downSince'] : []),
      ],
    );
    if (written) return { countsAgainstOrder: true, state: step.state };
  }
  throw new Error('The health of a market kept changing under a report');
};

/** The markets whose check is due. */
export const dueProbes = (now: Date): Promise<HealthRow[]> =>
  ExchangeHealthModel.find({
    state: { $in: ['retrying', 'down'] },
    nextTryAt: { $lte: now },
  }).lean();

/**
 * Takes a due check for this worker alone, for `PROBE_CLAIM_MS`. False when another took it, or it is not due any more. A check long overdue
 * marks the series as one nobody watched.
 */
export const claimProbe = async (row: HealthRow, now: Date): Promise<boolean> => {
  const overdue =
    isSet(row.nextTryAt) && now.getTime() - row.nextTryAt.getTime() >= UNWATCHED_AFTER_MS;
  const result = await ExchangeHealthModel.updateOne(
    { _id: row._id, state: row.state, tries: row.tries, nextTryAt: { $lte: now } },
    {
      $set: {
        nextTryAt: new Date(now.getTime() + PROBE_CLAIM_MS),
        ...(overdue ? { unwatched: true } : {}),
      },
    },
  );
  return result.modifiedCount === 1;
};

/** The check failed: one more try of the series, and `down` at the tenth. */
export const probeFailed = async ({
  row,
  retryAfterMs,
  now,
}: {
  row: HealthRow;
  retryAfterMs?: number | undefined;
  now: Date;
}): Promise<boolean> => {
  const tries = row.tries + 1;
  const step = nextSeriesStep({ tries, downSince: row.downSince, retryAfterMs, now });
  return compareAndSet(row, { ...stepFields(step), tries });
};

/** The check was answered: the waiting orders are dealt with before anything of this market goes out. */
export const probeAnswered = (row: HealthRow, now: Date): Promise<boolean> =>
  compareAndSet(row, { state: 'recovering', recoveringSince: now, lastRecoveryPassAt: now }, [
    'nextTryAt',
  ]);

/** A pass of a recovery over the waiting orders. */
export const markRecoveryPass = (row: HealthRow, now: Date): Promise<boolean> =>
  compareAndSet(row, { lastRecoveryPassAt: now });

/**
 * A recovery found after a long silence (the worker was away in the middle of it): nobody watched the exchange, so every waiting order, the ones
 * it already released included, is judged again as part of a series nobody watched.
 */
export const restartRecoveryUnwatched = (row: HealthRow, now: Date): Promise<boolean> =>
  compareAndSet(row, { recoveringSince: now, lastRecoveryPassAt: now, unwatched: true });

/** Every waiting order was dealt with: the market answers again. The series is kept for a while (`OUTAGE_SAME_SERIES_WITHIN_MS`). */
export const finishRecovery = (row: HealthRow, now: Date): Promise<boolean> =>
  compareAndSet(row, { state: 'up', recoveredAt: now });

/** The exchange took an order, or refused it for the order's own sake: trading works, and the series that may have been is over. */
export const confirmTrading = async (market: Market): Promise<void> => {
  await ExchangeHealthModel.updateOne(
    {
      exchange: market.exchange,
      network: market.network,
      state: 'up',
      startedAt: { $exists: true },
    },
    {
      $set: { tries: 0 },
      $unset: { startedAt: 1, downSince: 1, recoveredAt: 1, recoveringSince: 1, unwatched: 1 },
    },
  );
};
