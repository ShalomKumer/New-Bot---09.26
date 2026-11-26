import type { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OUTAGE_RUN_BY_ITSELF_WITHIN_MS } from '@app/shared';
import { ExchangeAdapterError } from '../../../exchanges/adapter.js';
import { ExchangeOrderError } from '../../../exchanges/exchange-order.types.js';
import {
  ConnectionModel,
  ExchangeHealthModel,
  OrderModel,
  ProposalModel,
  SignalModel,
} from '../../../platform/db/models.js';
import {
  seedBot,
  seedProposal,
  seedSignal,
  seedStrategy,
  seedUser,
} from '../../../test/engine-fixtures.js';
import { createHeldOrderService } from '../../orders/held/held.service.js';
import { createEngineHarness, T0 } from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { healthOf, reportOutage, type Market } from '../../exchange-health/exchange-health.js';
import { runOrders } from '../execution/run-orders.js';
import { isSet } from '../../../platform/is-set.js';
import { ORDER_MAX_SENDS, ORDER_VALIDITY_MS, OUTAGE_TRIES } from '../engine.constants.js';
import { fanOutSignal } from '../fan-out/fan-out-signal.js';
import { disposeWaiting } from './dispose-waiting.js';
import { settleAfterFanOut } from './settle-after-fan-out.js';

/**
 * The ways an order that waited could be sent when it must not be, or be dropped when it must wait, found by the QA review of
 * `feature/engine-connectivity`: each test is one of its scenarios.
 */
useMemoryMongo();

const { scene, now, advance, setClock, reset, logger } = createEngineHarness();
beforeEach(async () => {
  reset();
  await ExchangeHealthModel.syncIndexes();
  await OrderModel.syncIndexes();
});

type Scene = Awaited<ReturnType<typeof scene>>;

const TESTNET: Market = { exchange: 'binance', network: 'testnet' };
const health = async () => (await healthOf(TESTNET))!;
const HOUR = 60 * 60_000;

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

const toNextCheck = async (): Promise<void> => {
  const { nextTryAt } = await health();
  if (nextTryAt && nextTryAt > now()) setClock(nextTryAt);
};

const failTheRestOfTheSeries = async (t: Scene): Promise<void> => {
  for (let i = 0; i < OUTAGE_TRIES; i += 1) {
    if ((await health()).state === 'down') return;
    await toNextCheck();
    await t.run();
  }
};

const untilDown = async (t: Scene): Promise<void> => {
  goQuiet(t);
  await t.run();
  await failTheRestOfTheSeries(t);
  expect((await health()).state).toBe('down');
};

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

const signalAt = (t: Scene, action: 'buy' | 'sell', receivedAt: Date, status = 'processing') =>
  seedSignal(t.strategy._id, { action, receivedAt, status });

const fanned = async (t: Scene, action: 'buy' | 'sell', secondsLater: number) => {
  const signal = await signalAt(
    t,
    action,
    new Date(t.signal.receivedAt.getTime() + secondsLater * 1_000),
  );
  await fanOutSignal({ signal, now });
  return signal;
};

const orderOf = async (signalId: Types.ObjectId) =>
  (await OrderModel.findOne({ signalId }).lean())!;

const approved = async (t: Scene): Promise<void> => {
  await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });
  await OrderModel.updateOne({ _id: t.order._id }, { approvedAt: now() });
};

describe('after a gap with no checks (the worker was down)', () => {
  /** One failure, and then nothing looks at the market for `gap`. */
  const gapAfterOneFailure = async (t: Scene, gap: number): Promise<void> => {
    goQuiet(t);
    await t.run();
    advance(gap);
  };

  it.each([
    ['for two days', 48 * HOUR],
    ['for half an hour', HOUR / 2],
  ])('never sends by itself an order that waited %s: its owner decides', async (_name, gap) => {
    const t = await scene();
    await gapAfterOneFailure(t, gap);

    await answerNextCheck(t);
    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('held');
  });

  it('never sends by itself an approved order either', async () => {
    const t = await scene();
    await approved(t);
    await gapAfterOneFailure(t, HOUR / 2);

    await answerNextCheck(t);

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('held');
  });

  it('nor an order of an alert that came during the gap and was fanned out after it', async () => {
    const t = await scene();
    await gapAfterOneFailure(t, 2 * HOUR);
    await OrderModel.updateOne({ _id: t.order._id }, { status: 'skipped', skipReason: 'stale' });
    const during = await signalAt(t, 'buy', new Date(now().getTime() - HOUR));
    await fanOutSignal({ signal: during, now });
    await SignalModel.updateMany({}, { status: 'completed' });

    await answerNextCheck(t);

    expect(t.exchange.placements).toHaveLength(0);
    expect((await orderOf(during._id)).status).toBe('held');
  });
});

describe('a later alert that wrote nothing for the bot', () => {
  it('still cancels the waiting buy: paused when the sell came, and on again before the exchange answered', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    await untilDown(t);
    await ConnectionModel.updateOne({ _id: t.bot._id }, { status: 'paused' });
    const sell = await fanned(t, 'sell', 30);
    await ConnectionModel.updateOne({ _id: t.bot._id }, { status: 'active' });

    await answerNextCheck(t);

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'cancelled_out' });
    expect((await t.reload())?.closedBy).toEqual(sell._id);
  });

  it('a pause closes an order that waits for its exchange, like a waiting proposal', async () => {
    const t = await scene();
    await untilDown(t);
    await ConnectionModel.updateOne({ _id: t.bot._id }, { status: 'paused' });

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'bot_not_active' });
  });

  it('closes a held order too: it is not listed for ever as something that can be renewed', async () => {
    const t = await scene();
    await approved(t);
    await untilDown(t);
    await answerNextCheck(t);
    await seedSignal(t.strategy._id, {
      action: 'sell',
      receivedAt: new Date(now().getTime() - 1_000),
      status: 'completed',
    });

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'cancelled_out' });
  });
});

describe('a sent order that turns out not to exist, after an outage', () => {
  const sellLostAsTheExchangeWentDown = async () => {
    const t = await scene({ side: 'sell', balances: { USDT: '0', BTC: '100' } });
    await SignalModel.updateMany({}, { status: 'completed' });
    t.exchange.script = [{ type: 'never_placed' }];
    await t.run();
    expect((await t.reload())?.status).toBe('submitted');
    t.exchange.failPing = true;
    await failTheRestOfTheSeries(t);
    await watchUntil(t, new Date(now().getTime() + 40 * 60_000));
    return t;
  };

  /** Runs until the order left `submitted` and the step after it ran. */
  const proveAndSettle = async (t: Scene): Promise<void> => {
    await answerNextCheck(t);
    for (let i = 0; i < 4; i += 1) {
      advance(60_000);
      await t.run();
    }
  };

  it('runs an automatic one within 24 hours, as the user’s rule says, instead of dropping it as stale', async () => {
    const t = await sellLostAsTheExchangeWentDown();

    await proveAndSettle(t);

    expect((await t.reload())?.status).toBe('filled');
    expect(t.exchange.fills).toHaveLength(1);
  });

  it('hands an approved one to its owner', async () => {
    const t = await sellLostAsTheExchangeWentDown();
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });
    await OrderModel.updateOne({ _id: t.order._id }, { approvedAt: now() });

    await proveAndSettle(t);

    expect((await t.reload())?.status).toBe('held');
    expect(t.exchange.fills).toHaveLength(0);
  });

  it('cancels it with an opposite alert that came while it waited: neither is traded', async () => {
    const t = await sellLostAsTheExchangeWentDown();
    const buy = await fanned(t, 'buy', 30);
    await SignalModel.updateMany({}, { status: 'completed' });

    await proveAndSettle(t);

    expect(t.exchange.fills).toHaveLength(0);
    expect((await t.reload())?.skipReason).toBe('cancelled_out');
    expect((await orderOf(buy._id)).skipReason).toBe('cancelled_out');
  });
});

describe('alerts fanned out of order', () => {
  it('never leaves the middle one to trade alone: a newer alert is settled only after the ones before it', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    await approved(t);
    await untilDown(t);
    await answerNextCheck(t);
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'auto' });
    await OrderModel.updateOne({ _id: t.order._id }, { $unset: { approvedAt: 1 } });
    // The second alert's fan-out failed and waits for the reaper; the third is fanned out first.
    const second = await signalAt(t, 'buy', new Date(t.signal.receivedAt.getTime() + 10_000));
    const third = await fanned(t, 'sell', 20);
    await SignalModel.updateOne({ _id: third._id }, { status: 'completed' });

    await fanOutSignal({ signal: second, now });
    await SignalModel.updateMany({}, { status: 'completed' });
    await t.run();
    await t.run();

    // As in order: the held buy is replaced by the second, and the second and the third both run.
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'replaced' });
    expect((await orderOf(second._id)).status).toBe('filled');
    expect((await orderOf(third._id)).status).toBe('filled');
    expect(t.exchange.placements.map((p) => p.side)).toEqual(['buy', 'sell']);
  });
});

describe('the 24 hours at the moment of the send', () => {
  it('holds an order released just before 24 hours that gets its turn after them', async () => {
    const t = await scene();
    await untilDown(t);
    await watchUntil(
      t,
      new Date(t.signal.receivedAt.getTime() + OUTAGE_RUN_BY_ITSELF_WITHIN_MS - 6 * 60_000),
    );
    comeBack(t);
    await toNextCheck();
    setClock(new Date(t.signal.receivedAt.getTime() + OUTAGE_RUN_BY_ITSELF_WITHIN_MS - 30_000));
    await t.outage();
    expect((await t.reload())?.status).toBe('pending');

    advance(2 * 60_000);
    await runOrders(t.dependencies);

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('held');
  });
});

describe('two workers', () => {
  it('never sends one half of a pair the other worker is closing: it looks again under the lock', async () => {
    const t = await scene();
    const sell = await signalAt(t, 'sell', new Date(t.signal.receivedAt.getTime() + 30_000));
    await fanOutSignal({ signal: sell, now });
    await SignalModel.updateMany({}, { status: 'completed' });
    // The older half waits for its owner, so this worker settles the pair before it takes the bot.
    await OrderModel.updateOne({ _id: t.order._id }, { status: 'held', heldAt: now() });
    const write = OrderModel.updateOne.bind(OrderModel) as (...args: unknown[]) => unknown;
    vi.spyOn(OrderModel, 'updateOne').mockImplementationOnce(((...args: unknown[]) => {
      // The other worker closes the older half just before this one tries to: this one's close misses.
      const other = write(
        { _id: t.order._id },
        { status: 'skipped', skipReason: 'cancelled_out', closedBy: sell._id },
      ) as Promise<unknown>;
      return other.then(() => write(...args));
    }) as never);

    await runOrders(t.dependencies);

    expect(t.exchange.placements).toHaveLength(0);
    vi.restoreAllMocks();
    await t.run();
    expect((await orderOf(sell._id)).skipReason).toBe('cancelled_out');
    expect(t.exchange.placements).toHaveLength(0);
  });
});

describe('an alert still being fanned out when the exchange answers', () => {
  it('keeps the market recovering, and nothing is released, until the alert wrote what it writes', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    await untilDown(t);
    const sell = await signalAt(
      t,
      'sell',
      new Date(t.signal.receivedAt.getTime() + 30_000),
      'pending',
    );

    await answerNextCheck(t);

    expect((await health()).state).toBe('recovering');
    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('pending');

    await SignalModel.updateOne({ _id: sell._id }, { status: 'processing' });
    await fanOutSignal({ signal: (await SignalModel.findById(sell._id))!, now });
    await t.run();

    expect((await health()).state).toBe('up');
    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.skipReason).toBe('cancelled_out');
    expect((await orderOf(sell._id)).skipReason).toBe('cancelled_out');
  });
});

describe('the second look of the QA review', () => {
  const renew = (t: Scene) =>
    createHeldOrderService({ audit: t.dependencies.audit, now }).resume(
      t.order._id.toString(),
      t.user._id.toString(),
      { ip: undefined, userAgent: undefined },
    );

  it('sends a renewed order that was once sent, proved absent after a down outage, and held', async () => {
    const t = await scene();
    await approved(t);
    await SignalModel.updateMany({}, { status: 'completed' });
    t.exchange.script = [{ type: 'never_placed' }];
    await t.run();
    t.exchange.failPing = true;
    await failTheRestOfTheSeries(t);
    await answerNextCheck(t);
    for (let i = 0; i < 3; i += 1) {
      advance(60_000);
      await t.run();
    }
    expect((await t.reload())?.status).toBe('held');

    await renew(t);
    await t.run();

    expect((await t.reload())?.status).toBe('filled');
  });

  it('does not close a held order by a later alert while an earlier one is still being fanned out', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    await OrderModel.updateOne({ _id: t.order._id }, { status: 'held', heldAt: now() });
    const second = await signalAt(t, 'buy', new Date(t.signal.receivedAt.getTime() + 10_000));
    const third = await fanned(t, 'sell', 20);
    await SignalModel.updateOne({ _id: third._id }, { status: 'completed' });
    // A whole tick of the worker between the two fan-outs, with the second still open.
    await t.run();
    expect((await t.reload())?.status).toBe('held');

    await fanOutSignal({ signal: second, now });
    await SignalModel.updateMany({}, { status: 'completed' });
    await t.run();
    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'replaced' });
    expect(t.exchange.placements.map((p) => p.side)).toEqual(['buy', 'sell']);
  });

  it('does not cancel an order of the new account by closing one of the account the bot left', async () => {
    const t = await scene({ side: 'buy' });
    await SignalModel.updateMany({}, { status: 'completed' });
    await untilDown(t);
    await ConnectionModel.updateOne({ _id: t.bot._id }, { 'account.exchangeUid': 'new-account' });
    const sell = await fanned(t, 'sell', 30);
    await SignalModel.updateMany({}, { status: 'completed' });

    await answerNextCheck(t);

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'account_changed' });
    expect((await orderOf(sell._id)).skipReason).not.toBe('cancelled_out');
  });

  it('closes an approved order whose bot was made automatic while it waited, even after a short failure', async () => {
    const t = await scene();
    await approved(t);
    await SignalModel.updateMany({}, { status: 'completed' });
    goQuiet(t);
    await t.run();
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'auto' });
    comeBack(t);
    await toNextCheck();

    // The recovery alone, before the check of the waiting orders could close it.
    await t.outage();
    await runOrders(t.dependencies);

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'mode_changed' });
  });

  /** A second strategy with a bot and an order, whose strategy has an alert that is not fanned out yet. */
  const otherStrategyStuck = async (t: Scene) => {
    const strategy = await seedStrategy();
    const user = await seedUser();
    await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      createdAt: new Date(T0.getTime() - HOUR),
    });
    const first = await seedSignal(strategy._id, {
      receivedAt: new Date(t.signal.receivedAt.getTime() + 1_000),
      status: 'processing',
    });
    await fanOutSignal({ signal: first, now });
    await SignalModel.updateMany({ _id: first._id }, { status: 'completed' });
    return seedSignal(strategy._id, {
      receivedAt: new Date(t.signal.receivedAt.getTime() + 2_000),
      status: 'pending',
    });
  };

  it('does not drop a released order while the recovery waits long for another strategy', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    const stuck = await otherStrategyStuck(t);
    await untilDown(t);
    await answerNextCheck(t);
    // The worker keeps ticking for twelve minutes while the other strategy's alert stays open.
    for (let i = 0; i < 24; i += 1) {
      advance(30_000);
      await t.run();
    }
    expect((await health()).state).toBe('recovering');

    await SignalModel.updateOne({ _id: stuck._id }, { status: 'failed' });
    await t.run();
    await t.run();

    expect((await t.reload())?.status).toBe('filled');
  });

  it('judges again what a recovery released before the worker stopped for long', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    const stuck = await otherStrategyStuck(t);
    await untilDown(t);
    await answerNextCheck(t);
    advance(2 * HOUR);
    await SignalModel.updateOne({ _id: stuck._id }, { status: 'failed' });

    await t.run();
    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('held');
  });
});

describe('what the code review found', () => {
  it('does not let an old send make a later stale order look fresh', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    // Sent once, long ago, and refused; it went stale later while its market answered.
    await OrderModel.updateOne(
      { _id: t.order._id },
      {
        attempts: 1,
        submittedAt: new Date(now().getTime() - HOUR / 2),
        notAfter: new Date(now().getTime() - 60_000),
      },
    );

    await disposeWaiting(
      (await OrderModel.findById(t.order._id).lean())!,
      { startedAt: now(), recoveringSince: now() },
      t.dependencies,
    );

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'stale' });
  });

  it('asks nothing about each bot when an alert is fanned out in normal operation', async () => {
    const t = await scene();
    const found = vi.spyOn(OrderModel, 'find');
    const one = vi.spyOn(OrderModel, 'findOne');
    const proposals = vi.spyOn(ProposalModel, 'findOne');

    await settleAfterFanOut({
      bots: Array.from({ length: 5 }, () => ({ connectionId: t.bot._id, ...TESTNET })),
      now,
      logger,
      signalId: t.signal._id,
    });

    expect(found).not.toHaveBeenCalled();
    expect(one).not.toHaveBeenCalled();
    expect(proposals).not.toHaveBeenCalled();
  });
});

describe('the smaller holes', () => {
  it('finishes a pair whose closed half is a proposal, and one whose survivor is a proposal', async () => {
    const t = await scene();
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });
    await OrderModel.updateOne({ _id: t.order._id }, { status: 'held', heldAt: now() });
    const sell = await signalAt(t, 'sell', new Date(t.signal.receivedAt.getTime() + 30_000));
    const proposal = await seedProposal((await ConnectionModel.findById(t.bot._id))!, sell);
    // The held order was closed as cancelled out by the proposal, and the process died before the proposal was.
    await OrderModel.updateOne(
      { _id: t.order._id },
      { status: 'skipped', skipReason: 'cancelled_out', closedBy: sell._id },
    );

    await settleAfterFanOut({
      bots: [{ connectionId: t.bot._id, ...TESTNET }],
      now,
      logger,
      signalId: sell._id,
    });

    expect((await ProposalModel.findById(proposal._id).lean())?.state).toBe('cancelled_out');
  });

  it('finishes a pair whose closed half is a proposal: the order that survived it never trades alone', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    const older = await signalAt(
      t,
      'sell',
      new Date(t.signal.receivedAt.getTime() - 30_000),
      'completed',
    );
    const proposal = await seedProposal((await ConnectionModel.findById(t.bot._id))!, older);
    // The proposal was closed as cancelled out by the order's signal, and the process died before the order was.
    await ProposalModel.updateOne(
      { _id: proposal._id },
      { state: 'cancelled_out', closedBy: t.signal._id },
    );

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'cancelled_out' });
  });

  it('holds an alert 24 hours old that is no owner’s decision as soon as it is judged, whatever the series was', async () => {
    const t = await scene();
    await SignalModel.updateMany({}, { status: 'completed' });
    const later = new Date(t.signal.receivedAt.getTime() + OUTAGE_RUN_BY_ITSELF_WITHIN_MS);
    setClock(later);
    await OrderModel.updateOne(
      { _id: t.order._id },
      { notAfter: new Date(later.getTime() + HOUR) },
    );

    await disposeWaiting(
      (await OrderModel.findById(t.order._id).lean())!,
      { startedAt: new Date(later.getTime() - 60_000), recoveringSince: later },
      t.dependencies,
    );

    expect((await t.reload())?.status).toBe('held');
  });

  it('does not let an order of an account the bot left cancel one of its new account', async () => {
    const t = await scene();
    goQuiet(t);
    await t.run();
    await ConnectionModel.updateOne({ _id: t.bot._id }, { 'account.exchangeUid': 'new-account' });

    const sell = await fanned(t, 'sell', 30);

    expect((await orderOf(sell._id)).status).toBe('pending');
  });

  it('keeps a ban the exchange asks for even for an order that is no longer counted', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'reply_lost' }];
    await t.run();
    await OrderModel.updateOne({ _id: t.order._id }, { exchangeFailures: 10 });
    await ExchangeHealthModel.deleteMany({});
    vi.spyOn(t.exchange.adapter, 'getOrderByClientId').mockRejectedValue(
      new ExchangeAdapterError('unreachable', undefined, 30 * 60_000),
    );
    advance(60_000);

    await t.run();

    expect((await health()).state).toBe('down');
  });

  it('sends one order no more than the cap for one decision of its owner, whatever its failures are', async () => {
    const t = await scene();
    vi.spyOn(t.exchange.adapter, 'placeMarketBuy').mockRejectedValue(
      new ExchangeOrderError('unknown', true),
    );
    const sends = vi.spyOn(t.exchange.adapter, 'placeMarketBuy');
    await OrderModel.updateOne(
      { _id: t.order._id },
      { notAfter: new Date(T0.getTime() + 24 * HOUR) },
    );

    for (let i = 0; i < 40; i += 1) {
      await t.run();
      advance(40_000);
    }

    expect(sends).toHaveBeenCalledTimes(ORDER_MAX_SENDS);
    expect((await t.reload())?.status).toBe('held');
  });

  it('starts the "never confirmed" hour again at every recovery from a down exchange', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'never_placed' }];
    await t.run();
    t.exchange.failPing = true;
    await failTheRestOfTheSeries(t);
    t.exchange.failPing = false;
    await toNextCheck();
    await t.outage();
    const first = (await t.reload())?.unconfirmedFrom;
    advance(2 * HOUR);
    await reportOutage({ market: TESTNET, now: now() });
    t.exchange.failPing = true;
    await failTheRestOfTheSeries(t);
    t.exchange.failPing = false;
    await toNextCheck();

    await t.outage();

    expect((await t.reload())?.unconfirmedFrom?.getTime()).toBeGreaterThan(first!.getTime() + HOUR);
  });

  it('keeps an ordinary short failure as it was: an order is released with a fresh validity', async () => {
    const t = await scene();
    goQuiet(t);
    await t.run();

    await answerNextCheck(t);

    expect((await t.reload())?.status).toBe('filled');
    expect(ORDER_VALIDITY_MS).toBeGreaterThan(0);
  });
});
