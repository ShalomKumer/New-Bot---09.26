import { beforeEach, describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../test/helpers.js';
import {
  OUTAGE_RETRY_DELAYS_MS,
  OUTAGE_SAME_SERIES_WITHIN_MS,
  OUTAGE_TRIES,
  PROBE_CLAIM_MS,
} from '../engine/engine.constants.js';
import { ExchangeHealthModel } from './exchange-health.model.js';
import {
  claimProbe,
  confirmTrading,
  dueProbes,
  finishRecovery,
  healthOf,
  isAnswering,
  isInDownSeries,
  probeAnswered,
  probeFailed,
  reportOutage,
  type Market,
} from './exchange-health.js';

useMemoryMongo();

const TESTNET: Market = { exchange: 'binance', network: 'testnet' };
const MAINNET: Market = { exchange: 'binance', network: 'mainnet' };
const T0 = new Date('2026-06-01T12:00:00Z');
const at = (ms: number): Date => new Date(T0.getTime() + ms);

beforeEach(async () => {
  await ExchangeHealthModel.syncIndexes();
});

const row = async (market: Market = TESTNET) => (await healthOf(market))!;

/** Fails the due check until the series is down, and returns when the last check failed. */
const failUntilDown = async (): Promise<Date> => {
  let clock = T0;
  await reportOutage({ market: TESTNET, now: clock });
  for (let i = 1; i < OUTAGE_TRIES; i += 1) {
    clock = (await row()).nextTryAt!;
    await probeFailed({ row: await row(), now: clock });
  }
  return clock;
};

describe('the health of a market', () => {
  it('answers when nothing was ever written about it', async () => {
    expect(await healthOf(TESTNET)).toBeNull();
    expect(isAnswering(null)).toBe(true);
  });

  it('starts a series at the first failure, and says that failure counts', async () => {
    const report = await reportOutage({ market: TESTNET, now: T0 });

    expect(report).toEqual({ countsAgainstOrder: true, state: 'retrying' });
    expect(await row()).toMatchObject({
      state: 'retrying',
      tries: 1,
      startedAt: T0,
      nextTryAt: at(OUTAGE_RETRY_DELAYS_MS[0]!),
    });
  });

  it('makes one series of many failures at once', async () => {
    const reports = await Promise.all(
      Array.from({ length: 8 }, () => reportOutage({ market: TESTNET, now: T0 })),
    );

    expect(reports.filter((r) => r.countsAgainstOrder)).toHaveLength(1);
    expect(await ExchangeHealthModel.countDocuments()).toBe(1);
    expect((await row()).tries).toBe(1);
  });

  it('keeps the markets apart: one that does not answer leaves the other as it was', async () => {
    await reportOutage({ market: TESTNET, now: T0 });

    expect(isAnswering(await healthOf(MAINNET))).toBe(true);
  });

  it('keeps one row for each market, by the database', async () => {
    await ExchangeHealthModel.create({ ...TESTNET });

    await expect(ExchangeHealthModel.create({ ...TESTNET })).rejects.toMatchObject({ code: 11000 });
  });

  it('does not count a failure of a step that was already in flight, and keeps a longer wait asked for', async () => {
    await reportOutage({ market: TESTNET, now: T0 });

    const second = await reportOutage({ market: TESTNET, retryAfterMs: 60_000, now: T0 });

    expect(second.countsAgainstOrder).toBe(false);
    expect(await row()).toMatchObject({ tries: 1, nextTryAt: at(60_000) });
  });

  it('is down after ten failed tries, and says so only then', async () => {
    const last = await failUntilDown();

    const health = await row();
    expect(health).toMatchObject({ state: 'down', tries: OUTAGE_TRIES, downSince: last });
    expect(isInDownSeries(health)).toBe(true);
  });

  it('is not yet "down" for a person while the tries go on', async () => {
    await reportOutage({ market: TESTNET, now: T0 });

    expect(isInDownSeries(await row())).toBe(false);
  });

  it('lets one worker take a due check, and no one before it is due', async () => {
    await reportOutage({ market: TESTNET, now: T0 });
    expect(await dueProbes(at(1_000))).toHaveLength(0);
    const due = (await dueProbes(at(OUTAGE_RETRY_DELAYS_MS[0]!)))[0]!;

    const claims = await Promise.all([
      claimProbe(due, at(OUTAGE_RETRY_DELAYS_MS[0]!)),
      claimProbe(due, at(OUTAGE_RETRY_DELAYS_MS[0]!)),
    ]);

    expect(claims.filter(Boolean)).toHaveLength(1);
    expect((await row()).nextTryAt).toEqual(at(OUTAGE_RETRY_DELAYS_MS[0]! + PROBE_CLAIM_MS));
  });

  it('goes to recovering when the check is answered, and to up when the waiting orders were dealt with', async () => {
    await reportOutage({ market: TESTNET, now: T0 });
    await probeAnswered(await row(), at(5_000));
    expect(await row()).toMatchObject({ state: 'recovering', recoveringSince: at(5_000) });
    expect(isAnswering(await row())).toBe(false);

    await finishRecovery(await row(), at(6_000));

    expect(await row()).toMatchObject({ state: 'up', recoveredAt: at(6_000), tries: 1 });
    expect(isAnswering(await row())).toBe(true);
  });

  it('carries the same series on when it fails again right after answering the check, so it reaches down', async () => {
    let clock = T0;
    await reportOutage({ market: TESTNET, now: clock });
    // The exchange answers the check each time, and takes no order: nine times more it fails an order's step.
    for (let i = 2; i <= OUTAGE_TRIES; i += 1) {
      await probeAnswered(await row(), clock);
      await finishRecovery(await row(), clock);
      clock = new Date(clock.getTime() + 1_000);
      await reportOutage({ market: TESTNET, now: clock });
    }

    expect(await row()).toMatchObject({ state: 'down', tries: OUTAGE_TRIES, startedAt: T0 });
  });

  it('is down at once when a series that reached down comes back', async () => {
    const last = await failUntilDown();
    await probeAnswered(await row(), last);
    await finishRecovery(await row(), last);

    const again = await reportOutage({ market: TESTNET, now: new Date(last.getTime() + 1_000) });

    expect(again).toEqual({ countsAgainstOrder: true, state: 'down' });
    expect((await row()).downSince).toEqual(last);
  });

  it('starts a new series when the failure comes long after the exchange answered again', async () => {
    const last = await failUntilDown();
    await probeAnswered(await row(), last);
    await finishRecovery(await row(), last);
    const later = new Date(last.getTime() + OUTAGE_SAME_SERIES_WITHIN_MS);

    await reportOutage({ market: TESTNET, now: later });

    expect(await row()).toMatchObject({ state: 'retrying', tries: 1, startedAt: later });
    expect((await row()).downSince).toBeUndefined();
  });

  it('starts a new series once an order was taken: trading works', async () => {
    const last = await failUntilDown();
    await probeAnswered(await row(), last);
    await finishRecovery(await row(), last);

    await confirmTrading(TESTNET);
    await reportOutage({ market: TESTNET, now: new Date(last.getTime() + 1_000) });

    expect(await row()).toMatchObject({ state: 'retrying', tries: 1 });
    expect((await row()).downSince).toBeUndefined();
  });

  it('does not take an order accepted while it does not answer as proof that it does', async () => {
    await reportOutage({ market: TESTNET, now: T0 });

    await confirmTrading(TESTNET);

    expect(await row()).toMatchObject({ state: 'retrying', tries: 1, startedAt: T0 });
  });
});
