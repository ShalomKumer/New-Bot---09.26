import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clientOrderIdFor } from '../../orders/client-order-id.js';
import { createExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import { ConnectionModel, OrderModel } from '../../../platform/db/models.js';
import {
  seedBot,
  seedSignal,
  seedStrategy,
  seedUser,
  TEST_CREDENTIALS,
  testEncryptionKey,
} from '../../../test/engine-fixtures.js';
import { createFakeExchange } from '../../../test/fake-exchange.js';
import {
  createEngineHarness,
  NO_KEY_NOTICE,
  NO_REAL_MONEY,
  T0,
} from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import {
  NOT_FOUND_PROOF_MS,
  ORDER_MAX_EXCHANGE_FAILURES,
  RECHECK_AFTER_MS,
} from '../engine.constants.js';
import { createMarketReporter } from '../outage/market-reporter.js';
import { fanOutSignal } from '../fan-out/fan-out-signal.js';
import { runOrders } from './run-orders.js';
import { sendPending } from './send-pending.js';
import type { ExecutionContext, OrderRecord } from './execution-context.js';

useMemoryMongo();

const { scene, sentLongAgo, lines, audits, logger, audit, now, advance, reset } =
  createEngineHarness();
beforeEach(reset);

/** The context of one step, built by hand so a test can say how much of the lock is left. */
const contextFor = (
  t: Awaited<ReturnType<typeof scene>>,
  overrides: Partial<ExecutionContext> = {},
): ExecutionContext => ({
  adapter: t.exchange.adapter,
  credentials: TEST_CREDENTIALS,
  logger,
  audit,
  realMoney: NO_REAL_MONEY,
  now,
  market: createMarketReporter({
    market: { exchange: 'binance', network: 'testnet' },
    logger,
    now,
  }),
  lockMsLeft: () => 60_000,
  notifyKeyRejected: NO_KEY_NOTICE,
  ...overrides,
});

const pendingRecord = async (t: Awaited<ReturnType<typeof scene>>): Promise<OrderRecord> =>
  (await OrderModel.findById(t.order._id).lean())!;

describe('a step that stalled holds a lock that may lapse', () => {
  it('sends nothing when the lock has too little time left to cover the request, and the order stays pending', async () => {
    const t = await scene();

    await sendPending(await pendingRecord(t), contextFor(t, { lockMsLeft: () => 1_000 }));

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('pending');
    expect(lines.join('\n')).toContain('lock on a bot is too short');
  });

  it('sends when the lock has room', async () => {
    const t = await scene();

    await sendPending(await pendingRecord(t), contextFor(t, { lockMsLeft: () => 60_000 }));

    expect(t.exchange.placements).toHaveLength(1);
  });

  it('takes the time of the send right before the intent is written, after the reads that came before it', async () => {
    const t = await scene();
    // Every look at the clock is a second later than the one before: the stale check is the first, the intent is the second.
    let calls = 0;
    const slowClock = () => new Date(T0.getTime() + (calls += 1) * 1_000);

    await sendPending(await pendingRecord(t), contextFor(t, { now: slowClock }));

    const order = await t.reload();
    expect(order?.submittedAt).toEqual(new Date(T0.getTime() + 2_000));
    expect(order?.completedAt?.getTime()).toBeGreaterThan(order!.submittedAt!.getTime());
  });
});

describe('the head of a bot queue', () => {
  it('is the order in flight, so an older order made later never blocks it', async () => {
    const t = await scene();
    // An OLDER signal whose order is made after the one in flight.
    const older = await seedSignal(t.strategy._id, {
      receivedAt: new Date(T0.getTime() - 120_000),
      status: 'processing',
    });
    await fanOutSignal({ signal: older, now });
    await sentLongAgo(t.order._id, 40);
    t.exchange.orders.set(t.order.clientOrderId, {
      exchangeOrderId: 'ex-1',
      clientOrderId: t.order.clientOrderId,
      symbol: 'BTCUSDT',
      side: 'buy',
      state: 'filled',
      executedQuantity: '100',
      executedQuoteAmount: '100',
      averagePrice: '1',
      commissions: [],
    });

    await t.run();

    expect((await t.reload())?.status).toBe('filled');
    expect(t.exchange.placements).toHaveLength(0);
    expect(lines.join('\n')).not.toContain('already has an order in flight');
  });

  it('breaks a tie of time by the SIGNAL id, whatever order the orders were made in', async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    const user = await seedUser();
    const bot = await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      createdAt: new Date(T0.getTime() - 3_600_000),
    });
    const same = new Date(T0.getTime() - 60_000);
    const first = await seedSignal(strategy._id, { receivedAt: same, status: 'processing' });
    const second = await seedSignal(strategy._id, { receivedAt: same, status: 'processing' });
    // The second signal is fanned out FIRST, so its order has the smaller id.
    await fanOutSignal({ signal: second, now });
    await fanOutSignal({ signal: first, now });

    await runOrders({
      adapters: createExchangeAdapterRegistry([exchange.adapter]),
      encryptionKey: testEncryptionKey(),
      logger,
      audit,
      realMoney: NO_REAL_MONEY,
      notifyKeyRejected: NO_KEY_NOTICE,
      now,
    });

    expect(exchange.placements).toHaveLength(1);
    expect(exchange.placements[0]?.clientOrderId).toBe(
      clientOrderIdFor(first._id.toString(), bot._id.toString()),
    );
  });
});

describe('the earlier-signal gate', () => {
  it('also waits for an earlier signal the reaper gave back (it is pending again)', async () => {
    const t = await scene();
    await seedSignal(t.strategy._id, {
      receivedAt: new Date(T0.getTime() - 120_000),
      status: 'pending',
    });

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('pending');
  });
});

describe('an order that has failed against the exchange as often as one may', () => {
  it('is not sent again: once the exchange is shown to have none it waits for its owner, and is never failed', async () => {
    const t = await scene();
    await OrderModel.updateOne(
      { _id: t.order._id },
      {
        status: 'submitted',
        submittedAt: new Date(T0.getTime() - 40_000),
        attempts: 3,
        exchangeFailures: ORDER_MAX_EXCHANGE_FAILURES,
      },
    );

    // The first step proves the exchange has none and returns the order to pending; the next one hands it to its owner.
    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('held');
  });
});

describe('an order that was sent, in the cases that are easy to forget', () => {
  it('whose bot key does not open stays sent and is asked again soon: it cannot be asked now, and it is not "no trade"', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);
    await ConnectionModel.collection.updateOne(
      { _id: t.bot._id },
      { $set: { 'account.apiKeyEncrypted.ciphertext': 'AAAA' } },
    );

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    const waiting = await t.reload();
    expect(waiting?.status).toBe('submitted');
    expect(waiting?.nextAttemptAt).toEqual(new Date(T0.getTime() + RECHECK_AFTER_MS));
  });

  it('whose bot was deleted cannot be asked about, so it ends unconfirmed - never "no trade"', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);
    await ConnectionModel.deleteOne({ _id: t.bot._id });

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'connection_gone' });
    expect(audits.map((entry) => entry.action)).toContain('connection.order_unconfirmed');
  });
});

describe('a step that throws', () => {
  it('gives the bot back, leaves the order as it was, and logs only the name of the error', async () => {
    const t = await scene();
    const failing = vi
      .spyOn(OrderModel, 'updateOne')
      .mockRejectedValueOnce(new Error('db down https://x.example?signature=SECRET'));

    const result = await t.run();
    failing.mockRestore();

    expect(result.bots).toBe(0);
    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('pending');
    expect((await t.reloadBot())?.signalLockUntil).toBeUndefined();
    const written = lines.join('\n');
    expect(written).toContain('A bot step failed');
    expect(written).not.toContain('SECRET');
    expect(written).not.toContain('signature');
  });

  it('is tried again on the next pass, and trades then', async () => {
    const t = await scene();
    const failing = vi.spyOn(OrderModel, 'updateOne').mockRejectedValueOnce(new Error('db down'));
    await t.run();
    failing.mockRestore();

    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect((await t.reload())?.status).toBe('filled');
  });
});

describe('an order of an account that was deleted while it was being written', () => {
  it('is erased, not kept: the bot and its owner are both gone', async () => {
    const t = await scene();
    await ConnectionModel.deleteOne({ _id: t.bot._id });
    await t.user.deleteOne();

    await t.run();

    expect(await OrderModel.countDocuments({ _id: t.order._id })).toBe(0);
    expect(t.exchange.placements).toHaveLength(0);
  });

  it('is kept as a skipped order when only the bot was deleted and its owner is still here', async () => {
    const t = await scene();
    await ConnectionModel.deleteOne({ _id: t.bot._id });

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'connection_gone' });
  });
});

describe('an order sent again after an unknown outcome', () => {
  /** A send whose outcome is unknown, and the proof time that passes with the exchange having nothing. */
  const unknownThenProved = async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'never_placed' }];
    await t.run();
    advance(NOT_FOUND_PROOF_MS + 1_000);
    return t;
  };

  it('is not sent for a bot the owner paused in the meantime: the step that proves it only returns it to pending', async () => {
    const t = await unknownThenProved();
    await ConnectionModel.updateOne({ _id: t.bot._id }, { status: 'paused' });

    await t.run();
    expect((await t.reload())?.status).toBe('pending');
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'bot_not_active' });
  });

  it('is not sent for an account the exchange rejected in the meantime', async () => {
    const t = await unknownThenProved();
    await ConnectionModel.updateOne({ _id: t.bot._id }, { 'account.isUsable': false });

    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'account_unusable' });
  });

  it('is not sent for a bot that moved to another account in the meantime: it was sent, its old key is gone, so it ends unconfirmed', async () => {
    const t = await unknownThenProved();
    await ConnectionModel.updateOne(
      { _id: t.bot._id },
      { 'account.exchangeUid': 'another-account' },
    );

    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'account_changed' });
  });

  it('is still sent for a bot that is on, once, with the same id', async () => {
    const t = await unknownThenProved();

    // The proof, the judgement of an order that waited through a failure, and the send: a step each.
    await t.run();
    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(2);
    expect(t.exchange.fills).toHaveLength(1);
    expect((await t.reload())?.status).toBe('filled');
  });
});

describe('a lock that runs short while the intent is written', () => {
  it('sends nothing, and leaves the order sent so that it is asked about next', async () => {
    const t = await scene();
    // Enough lock before the intent, too little right after it.
    const readings = [60_000, 1_000];
    const lockMsLeft = () => readings.shift() ?? 1_000;

    await sendPending(await pendingRecord(t), contextFor(t, { lockMsLeft }));

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'submitted', attempts: 1 });
    expect(lines.join('\n')).toContain('ran short while the intent was written');
  });
});
