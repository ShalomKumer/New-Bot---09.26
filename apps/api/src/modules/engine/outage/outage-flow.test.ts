import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OUTAGE_RUN_BY_ITSELF_WITHIN_MS } from '@app/shared';
import { createExchangeAdapterRegistry, ExchangeAdapterError } from '../../../exchanges/adapter.js';
import { ExchangeOrderError } from '../../../exchanges/exchange-order.types.js';
import {
  ConnectionModel,
  ExchangeHealthModel,
  OrderModel,
  SignalModel,
} from '../../../platform/db/models.js';
import { seedBot, seedSignal, seedUser } from '../../../test/engine-fixtures.js';
import { createEngineHarness, T0 } from '../../../test/engine-scene.js';
import { createFakeExchange } from '../../../test/fake-exchange.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { healthOf, reportOutage, type Market } from '../../exchange-health/exchange-health.js';
import {
  ORDER_MAX_EXCHANGE_FAILURES,
  ORDER_VALIDITY_MS,
  OUTAGE_TRIES,
  UNCONFIRMED_AFTER_MS,
} from '../engine.constants.js';
import { runOrders } from '../execution/run-orders.js';
import { fanOutSignal } from '../fan-out/fan-out-signal.js';
import { isSet } from '../../../platform/is-set.js';
import { MailOutboxModel } from '../../mail-outbox/outbox.model.js';

/**
 * What happens to people's orders when an exchange does not answer (docs/engine.md, ADR-7): one series of tries for the market, ten tries in
 * about eight minutes, the 24-hour rule counted from the alert, the cancel of opposite actions, and what waits for its owner.
 */
useMemoryMongo();

const { scene, audits, lines, now, advance, setClock, reset } = createEngineHarness();
beforeEach(async () => {
  reset();
  await ExchangeHealthModel.syncIndexes();
  await OrderModel.syncIndexes();
});

type Scene = Awaited<ReturnType<typeof scene>>;

const TESTNET: Market = { exchange: 'binance', network: 'testnet' };

const health = async () => (await healthOf(TESTNET))!;

/** The exchange stops answering anything. */
const goQuiet = (t: Scene): void => {
  t.exchange.failFacts = true;
  t.exchange.failReads = true;
  t.exchange.failPing = true;
};

const comeBack = (t: Scene): void => {
  t.exchange.failFacts = false;
  t.exchange.failReads = false;
  t.exchange.failPing = false;
};

/** Moves the clock to the market's next check, when it is later than now. */
const toNextCheck = async (): Promise<void> => {
  const { nextTryAt } = await health();
  if (isSet(nextTryAt) && nextTryAt > now()) setClock(nextTryAt);
};

/** The first failure, then every check failing until the series is `down`. */
const untilDown = async (t: Scene): Promise<void> => {
  goQuiet(t);
  await t.run();
  for (let i = 0; i < OUTAGE_TRIES; i += 1) {
    if ((await health()).state === 'down') return;
    await toNextCheck();
    await t.run();
  }
  expect((await health()).state).toBe('down');
};

/** The exchange answers its next check; what waited is dealt with and the due orders run, all in one tick. */
const answerNextCheck = async (t: Scene): Promise<void> => {
  comeBack(t);
  await toNextCheck();
  await t.run();
};

/** Lets time pass as the worker would see it: every check on the way is made, so the exchange is watched all along. */
const watchUntil = async (t: Scene, target: Date): Promise<void> => {
  for (;;) {
    const { nextTryAt } = await health();
    if (!isSet(nextTryAt) || nextTryAt >= target) break;
    if (nextTryAt > now()) setClock(nextTryAt);
    await t.run();
  }
  setClock(target);
};

/** Another signal of the scene's strategy, fanned out now. */
const nextSignal = async (t: Scene, action: 'buy' | 'sell', secondsLater = 30) => {
  const signal = await seedSignal(t.strategy._id, {
    action,
    receivedAt: new Date(t.signal.receivedAt.getTime() + secondsLater * 1_000),
    status: 'processing',
  });
  await fanOutSignal({ signal, now });
  return signal;
};

const orderOf = async (signalId: Types.ObjectId) =>
  (await OrderModel.findOne({ signalId }).lean())!;

/** The scene's bot is manual and its order was approved by its owner. */
const approved = async (t: Scene): Promise<void> => {
  await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });
  await OrderModel.updateOne({ _id: t.order._id }, { approvedAt: now() });
};

const heldReasons = () =>
  audits
    .filter((entry) => entry.action === 'connection.order_held')
    .map((entry) => entry.metadata?.['reason']);

/** The mails the owners of held orders are owed, as the outbox keeps them: the reason and the moment of the hold, never an address. */
const heldMails = async () =>
  (await MailOutboxModel.find({ kind: 'order_held' }).sort({ createdAt: 1 }).lean()).map((row) => ({
    userId: row.userId,
    subjectId: row.subjectId,
    reason: row.reason,
    occurredAt: row.occurredAt,
  }));

describe('an exchange that does not answer', () => {
  it('is asked once: the first failure stops every other bot of its market, and one check follows', async () => {
    const t = await scene();
    for (let i = 0; i < 4; i += 1) {
      const user = await seedUser();
      await seedBot({
        userId: user._id,
        strategyId: t.strategy._id,
        createdAt: new Date(T0.getTime() - 3_600_000),
      });
    }
    await fanOutSignal({ signal: (await SignalModel.findById(t.signal._id))!, now });
    const rules = vi.spyOn(t.exchange.adapter, 'getSymbolRules');
    goQuiet(t);

    await t.run();
    await t.run();

    expect(await OrderModel.countDocuments()).toBe(5);
    expect(rules).toHaveBeenCalledTimes(1);
    expect(t.exchange.pings).toBe(0);

    await toNextCheck();
    await t.run();

    expect(t.exchange.pings).toBe(1);
    expect(rules).toHaveBeenCalledTimes(1);
  });

  it('is tried ten times in about eight minutes before it is down', async () => {
    const t = await scene();

    await untilDown(t);

    expect((await health()).tries).toBe(OUTAGE_TRIES);
    expect(t.exchange.pings).toBe(OUTAGE_TRIES - 1);
    const took = (await health()).downSince!.getTime() - T0.getTime();
    expect(took).toBeGreaterThanOrEqual(7 * 60_000);
    expect(took).toBeLessThanOrEqual(9 * 60_000);
    expect(lines.join('\n')).toContain('An exchange is down');
    expect((await t.reload())?.status).toBe('pending');
  });

  it('sends the order by itself when it answers within the series, even an approved one', async () => {
    const t = await scene();
    await approved(t);
    goQuiet(t);
    await t.run();
    await toNextCheck();
    await t.run();

    await answerNextCheck(t);

    expect(await t.reload()).toMatchObject({ status: 'filled' });
    expect(t.exchange.placements).toHaveLength(1);
    expect(heldReasons()).toEqual([]);
    expect(await heldMails()).toEqual([]);
  });

  it('does not let an order go stale while it waits: it is sent after more than its ten minutes', async () => {
    const t = await scene();
    await untilDown(t);
    await watchUntil(t, new Date(now().getTime() + 2 * ORDER_VALIDITY_MS));

    await answerNextCheck(t);

    expect((await t.reload())?.status).toBe('filled');
  });

  it('skips, as stale, an order that was already late before the exchange stopped answering', async () => {
    const t = await scene();
    setClock(new Date(t.order.notAfter.getTime() + 60_000));
    await reportOutage({ market: TESTNET, now: now() });

    await answerNextCheck(t);

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'stale' });
    expect(t.exchange.placements).toHaveLength(0);
  });
});

describe('after the exchange was down', () => {
  it("runs an automatic bot's order by itself while the alert is less than 24 hours old", async () => {
    const t = await scene();
    await untilDown(t);
    await watchUntil(
      t,
      new Date(t.signal.receivedAt.getTime() + OUTAGE_RUN_BY_ITSELF_WITHIN_MS - 10 * 60_000),
    );

    await answerNextCheck(t);

    expect((await t.reload())?.status).toBe('filled');
  });

  it("hands an approved order to its owner, however soon it answers: a manual bot's owner decides again", async () => {
    const t = await scene();
    await approved(t);
    await untilDown(t);

    await answerNextCheck(t);

    expect(await t.reload()).toMatchObject({ status: 'held' });
    expect(t.exchange.placements).toHaveLength(0);
    expect(heldReasons()).toEqual(['owner_decides']);
    expect(await heldMails()).toEqual([
      {
        userId: t.order.userId,
        subjectId: t.order._id,
        reason: 'owner_decides',
        occurredAt: (await t.reload())?.heldAt,
      },
    ]);
  });

  it('hands every order to its owner once the alert is 24 hours old, even while the exchange is still down', async () => {
    const t = await scene();
    await untilDown(t);
    const edge = new Date(t.signal.receivedAt.getTime() + OUTAGE_RUN_BY_ITSELF_WITHIN_MS);

    setClock(new Date(edge.getTime() - 1));
    await t.run();
    expect((await t.reload())?.status).toBe('pending');

    setClock(edge);
    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'held' });
    expect((await t.reload())?.heldAt).toEqual(edge);
    expect(heldReasons()).toEqual(['too_old']);
    expect((await health()).state).toBe('down');
    // The mail says when the order was handed over, not when it is sent: the exchange may be down for hours more.
    expect(await heldMails()).toEqual([
      { userId: t.order.userId, subjectId: t.order._id, reason: 'too_old', occurredAt: edge },
    ]);
  });

  it('never sends a held order by itself, however many times the worker looks', async () => {
    const t = await scene();
    await approved(t);
    await untilDown(t);
    await answerNextCheck(t);

    for (let i = 0; i < 5; i += 1) {
      advance(60_000);
      await t.run();
    }

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('held');
    // Looking again at a held order tells its owner nothing new: one hold, one mail.
    expect(await heldMails()).toHaveLength(1);
  });

  it('sends a renewed order whose alert is old when the exchange fails only briefly: a short failure holds nothing', async () => {
    const t = await scene();
    const later = new Date(t.signal.receivedAt.getTime() + 2 * OUTAGE_RUN_BY_ITSELF_WITHIN_MS);
    setClock(later);
    await OrderModel.updateOne(
      { _id: t.order._id },
      { resumedAt: later, notAfter: new Date(later.getTime() + ORDER_VALIDITY_MS) },
    );
    goQuiet(t);
    await t.run();
    await toNextCheck();
    await t.run();

    await answerNextCheck(t);

    expect((await t.reload())?.status).toBe('filled');
    expect(heldReasons()).toEqual([]);
  });

  it('hands a renewed order back to its owner when the exchange is down again: a renewal never runs by itself', async () => {
    const t = await scene();
    await OrderModel.updateOne({ _id: t.order._id }, { resumedAt: now() });
    await untilDown(t);

    await answerNextCheck(t);

    expect((await t.reload())?.status).toBe('held');
    expect(t.exchange.placements).toHaveLength(0);
  });

  it('finishes a recovery that was cut off, and only then answers again', async () => {
    const t = await scene();
    await approved(t);
    await untilDown(t);
    // The worker died right after the check was answered.
    await ExchangeHealthModel.updateOne({}, { state: 'recovering', recoveringSince: now() });
    comeBack(t);

    await t.run();

    expect((await t.reload())?.status).toBe('held');
    expect((await health()).state).toBe('up');
  });
});

describe('another alert while an action waits', () => {
  it('of the other side cancels both: nothing is traded when the exchange answers', async () => {
    const t = await scene();
    goQuiet(t);
    await t.run();

    const sell = await nextSignal(t, 'sell');

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'cancelled_out' });
    expect(await orderOf(sell._id)).toMatchObject({
      status: 'skipped',
      skipReason: 'cancelled_out',
    });
    expect((await t.reload())?.closedBy).toEqual(sell._id);
    await SignalModel.updateMany({}, { status: 'completed' });
    await answerNextCheck(t);
    expect(t.exchange.placements).toHaveLength(0);
  });

  it('of the same side takes the older one’s place: one order is sent, the newer one', async () => {
    const t = await scene();
    goQuiet(t);
    await t.run();

    const second = await nextSignal(t, 'buy');
    await SignalModel.updateMany({}, { status: 'completed' });
    await answerNextCheck(t);
    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'replaced' });
    expect((await orderOf(second._id)).status).toBe('filled');
    expect(t.exchange.placements).toHaveLength(1);
  });

  it('cancels a held order of the other side too, though the exchange answers again', async () => {
    const t = await scene();
    await approved(t);
    await untilDown(t);
    await answerNextCheck(t);
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });

    const sell = await nextSignal(t, 'sell', 3_600);

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'cancelled_out' });
    const { ProposalModel } = await import('../../../platform/db/models.js');
    expect(await ProposalModel.findOne({ signalId: sell._id }).lean()).toMatchObject({
      state: 'cancelled_out',
    });
    expect(t.exchange.placements).toHaveLength(0);
  });

  it('of the same side replaces a held order: the new proposal waits for the owner', async () => {
    const t = await scene();
    await approved(t);
    await untilDown(t);
    await answerNextCheck(t);

    const again = await nextSignal(t, 'buy', 3_600);

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'replaced' });
    const { ProposalModel } = await import('../../../platform/db/models.js');
    expect(await ProposalModel.findOne({ signalId: again._id }).lean()).toMatchObject({
      state: 'waiting',
    });
  });

  it.each([
    ['while the exchange does not answer', true],
    ['after it answers again', false],
  ])(
    'finishes a pair cut off between its two writes, %s: the survivor never trades alone',
    async (_name, quiet) => {
      const t = await scene();
      const sellSignal = await seedSignal(t.strategy._id, {
        action: 'sell',
        receivedAt: new Date(T0.getTime() - 30_000),
        status: 'completed',
      });
      await fanOutSignal({ signal: sellSignal, now });
      // The older was closed as cancelled out by the newer, and the process died before the newer was.
      await OrderModel.updateOne(
        { _id: t.order._id },
        { status: 'skipped', skipReason: 'cancelled_out', closedBy: sellSignal._id },
      );
      if (quiet) await reportOutage({ market: TESTNET, now: now() });

      if (quiet) await answerNextCheck(t);
      else await t.run();

      expect(await orderOf(sellSignal._id)).toMatchObject({
        status: 'skipped',
        skipReason: 'cancelled_out',
      });
      expect(t.exchange.placements).toHaveLength(0);
    },
  );

  it('closes nothing in normal operation: a buy and the sell after it are both sent, in order', async () => {
    const t = await scene();
    const sell = await nextSignal(t, 'sell');
    await SignalModel.updateMany({}, { status: 'completed' });

    await t.run();
    await t.run();

    expect(t.exchange.placements.map((p) => p.side)).toEqual(['buy', 'sell']);
    expect((await orderOf(sell._id)).status).toBe('filled');
  });
});

describe('an order the exchange keeps refusing', () => {
  /** Runs the worker again and again, moving the clock to whatever it waits for, until the order leaves `pending` or `submitted`. */
  const runUntilSettled = async (t: Scene, rounds = 40): Promise<void> => {
    for (let i = 0; i < rounds; i += 1) {
      await t.run();
      const order = (await t.reload())!;
      if (order.status !== 'pending' && order.status !== 'submitted') return;
      const row = await healthOf(TESTNET);
      const waits = [row?.state === 'up' ? null : row?.nextTryAt, order.nextAttemptAt]
        .filter((at): at is Date => isSet(at))
        .map((at) => at.getTime());
      setClock(new Date(Math.max(now().getTime() + 1_000, ...waits)));
    }
  };

  it('waits for its owner after ten failures, when it is alone and the exchange answers every check', async () => {
    const t = await scene();
    t.exchange.script = Array.from({ length: 60 }, () => ({
      type: 'refuse' as const,
      kind: 'transient' as const,
    }));

    await runUntilSettled(t);

    expect(await t.reload()).toMatchObject({
      status: 'held',
      exchangeFailures: ORDER_MAX_EXCHANGE_FAILURES,
    });
    expect(t.exchange.placements).toHaveLength(ORDER_MAX_EXCHANGE_FAILURES);
    expect(heldReasons()).toEqual(['exchange_failures']);
    expect((await heldMails()).map((mail) => mail.reason)).toEqual(['exchange_failures']);
    // The series the ten failures made reached "down": its owner is told like any other.
    expect((await health()).tries).toBeGreaterThanOrEqual(OUTAGE_TRIES);
  });

  it('does not hold the others back, and cannot stop its market for ever', async () => {
    const t = await scene();
    for (let i = 0; i < 3; i += 1) {
      const user = await seedUser();
      await seedBot({
        userId: user._id,
        strategyId: t.strategy._id,
        createdAt: new Date(T0.getTime() - 3_600_000),
      });
    }
    await fanOutSignal({ signal: (await SignalModel.findById(t.signal._id))!, now });
    await SignalModel.updateMany({}, { status: 'completed' });
    // Each bot has its own account: the one stand-in exchange has one balance, so every balance read finds it full.
    vi.spyOn(t.exchange.adapter, 'getFreeBalance').mockResolvedValue('100');
    const place = t.exchange.adapter.placeMarketBuy.bind(t.exchange.adapter);
    let refused = 0;
    vi.spyOn(t.exchange.adapter, 'placeMarketBuy').mockImplementation((credentials, request) => {
      if (request.clientOrderId !== t.order.clientOrderId) return place(credentials, request);
      refused += 1;
      return Promise.reject(new ExchangeOrderError('transient', false));
    });

    await runUntilSettled(t, 80);
    await t.run();

    expect((await t.reload())?.status).toBe('held');
    expect(refused).toBe(ORDER_MAX_EXCHANGE_FAILURES);
    expect(await OrderModel.countDocuments({ status: 'filled' })).toBe(3);
  });
});

describe('an order that was sent when the exchange stopped answering', () => {
  it('is asked about first, and is never "unconfirmed" while the exchange is down, however long', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'reply_lost' }];
    await t.run();
    expect((await t.reload())?.status).toBe('submitted');
    t.exchange.failPing = true;
    for (let i = 0; i < OUTAGE_TRIES; i += 1) {
      await toNextCheck();
      await t.run();
    }
    advance(3 * UNCONFIRMED_AFTER_MS);
    await t.run();
    expect((await t.reload())?.status).toBe('submitted');

    await answerNextCheck(t);
    advance(60_000);
    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 1 });
    expect(t.exchange.placements).toHaveLength(1);
  });

  it('counts its "never confirmed" hour from the moment the exchange answered again', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'never_placed' }];
    await t.run();
    t.exchange.failPing = true;
    for (let i = 0; i < OUTAGE_TRIES; i += 1) {
      await toNextCheck();
      await t.run();
    }
    advance(2 * UNCONFIRMED_AFTER_MS);
    // It answers the check, and then cannot be asked about this order for a reason that is not an outage.
    t.exchange.failureReason = 'unknown';
    t.exchange.failReads = true;
    t.exchange.failPing = false;
    await toNextCheck();
    await t.run();
    const recovered = now();
    expect((await t.reload())?.status).toBe('submitted');

    setClock(new Date(recovered.getTime() + UNCONFIRMED_AFTER_MS - 1_000));
    await t.run();
    expect((await t.reload())?.status).toBe('submitted');
    setClock(new Date(recovered.getTime() + UNCONFIRMED_AFTER_MS + 60_000));
    await t.run();

    expect((await t.reload())?.status).toBe('unconfirmed');
  });

  it('ends unconfirmed in the end when only the question about it never gets through, and stops pausing its market', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'reply_lost' }];
    await t.run();
    vi.spyOn(t.exchange.adapter, 'getOrderByClientId').mockRejectedValue(
      new ExchangeAdapterError('unreachable'),
    );

    for (let i = 0; i < 60; i += 1) {
      advance(5 * 60_000 + 1_000);
      await t.run();
      if ((await t.reload())?.status !== 'submitted') break;
    }

    expect((await t.reload())?.status).toBe('unconfirmed');
    expect((await t.reload())?.exchangeFailures).toBe(ORDER_MAX_EXCHANGE_FAILURES);
    expect(t.exchange.placements).toHaveLength(1);
  });
});

describe('a rejected key is not an outage', () => {
  it('stops the bot, hands the order to its owner, and the market is not made to wait', async () => {
    const t = await scene();
    t.exchange.failFacts = true;
    t.exchange.failureReason = 'invalid_credentials';

    await t.run();

    // Held, not rejected (docs/engine.md, ADR-10): the order was never sent, and its owner decides once the key is replaced.
    expect(await t.reload()).toMatchObject({ status: 'held', heldReason: 'key_rejected' });
    expect(await t.reloadBot()).toMatchObject({
      status: 'paused',
      pauseReason: 'key_rejected',
      account: { isUsable: false },
    });
    expect(await healthOf(TESTNET)).toBeNull();
    expect(t.exchange.placements).toHaveLength(0);
  });

  it('stays held through the ticks that follow, and is never sent', async () => {
    const t = await scene();
    t.exchange.failFacts = true;
    t.exchange.failureReason = 'invalid_credentials';

    await t.run();
    advance(60_000);
    await t.run();
    await t.run();

    expect((await t.reload())?.status).toBe('held');
    expect(t.exchange.placements).toHaveLength(0);
  });

  it('ends the order rejected when the bot was not running when the key was refused: nothing was stopped by it', async () => {
    const t = await scene();
    // The bot was claimed while running; its owner pauses it while the facts are read, and the key is refused.
    vi.spyOn(t.exchange.adapter, 'getSymbolRules').mockImplementationOnce(async () => {
      await ConnectionModel.collection.updateOne(
        { _id: t.bot._id },
        { $set: { status: 'paused' } },
      );
      throw new ExchangeAdapterError('invalid_credentials');
    });

    await t.run();

    expect(await t.reload()).toMatchObject({
      status: 'rejected',
      failureKind: 'invalid_credentials',
    });
  });
});

describe('the markets do not wait for each other', () => {
  it('is not starved by a market that does not answer, however many of its orders are older', async () => {
    const t = await scene({ network: 'mainnet' });
    await OrderModel.insertMany(
      Array.from({ length: 120 }, (_, i) => ({
        signalId: new Types.ObjectId(),
        connectionId: new Types.ObjectId(),
        userId: new Types.ObjectId(),
        strategyId: new Types.ObjectId(),
        exchange: 'binance',
        network: 'testnet',
        symbol: 'BTCUSDT',
        side: 'buy',
        clientOrderId: `old-${String(i)}`,
        signalReceivedAt: new Date(T0.getTime() - 600_000),
        notAfter: new Date(T0.getTime() + 600_000),
        accountExchangeUid: 'x',
        accountLabel: 'x',
      })),
    );
    await reportOutage({ market: TESTNET, now: now() });

    // This deployment trades on both markets: only the one that does not answer is left out.
    await runOrders({
      ...t.dependencies,
      adapters: createExchangeAdapterRegistry([
        t.exchange.adapter,
        createFakeExchange({}, 'testnet').adapter,
      ]),
    });

    expect((await t.reload())?.status).toBe('filled');
  });
});
