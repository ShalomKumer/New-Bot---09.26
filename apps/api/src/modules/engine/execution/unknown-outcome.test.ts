import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderModel } from '../../../platform/db/models.js';
import { MailOutboxModel } from '../../mail-outbox/outbox.model.js';
import { orderContextFixture } from '../../../test/engine-fixtures.js';
import { ConnectionModel } from '../../../platform/db/models.js';
import { seedSignal } from '../../../test/engine-fixtures.js';
import { createEngineHarness, T0 } from '../../../test/engine-scene.js';
import { fanOutSignal } from '../fan-out/fan-out-signal.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { NOT_FOUND_PROOF_MS, RECHECK_AFTER_MS, UNCONFIRMED_AFTER_MS } from '../engine.constants.js';

useMemoryMongo();

const { scene, audits, lines, now, advance, reset } = createEngineHarness();
beforeEach(reset);

type Scene = Awaited<ReturnType<typeof scene>>;

/**
 * A send whose answer was lost, the proof time that passed, and the exchange that says "no such order" (the reply is lost; `never_placed` leaves
 * nothing on the exchange, `hidden` leaves an order the lookup does not show). The next step is the one that decides what happens to the order.
 */
const lostThenProved = async (
  behaviour: 'hidden' | 'never_placed',
  options: Parameters<typeof scene>[0] = {},
): Promise<Scene> => {
  const t = await scene(options);
  t.exchange.script = [{ type: behaviour }];
  await t.run();
  expect(t.exchange.placements).toHaveLength(1);
  expect((await t.reload())?.status).toBe('submitted');
  advance(NOT_FOUND_PROOF_MS + 1_000);
  return t;
};

/** Steps of the worker, one after the other, for as long as the order is still unfinished (a step that returns an order to `pending` ends there). */
const runWhileUnfinished = async (t: Scene, steps = 6): Promise<void> => {
  for (let i = 0; i < steps; i += 1) {
    await t.run();
    const status = (await t.reload())?.status;
    if (status !== 'submitted' && status !== 'pending') return;
    // An order that waits for its turn (a retry, a pause of its market) is not due until a little time has passed.
    advance(30_000);
  }
};

/** A trade the account holds from the moment of the send (a manual one, of another size than the order's). */
const holdTrade = (
  t: Scene,
  overrides: Partial<Scene['exchange']['trades'][number]> = {},
): void => {
  t.exchange.trades.push({
    symbol: 'BTCUSDT',
    exchangeOrderId: 'manual-1',
    side: 'buy',
    at: T0,
    ...overrides,
  });
};

describe('an order whose answer was lost, and which the exchange does not show', () => {
  it('is NEVER sent again while the account holds a trade that may be it: it ends unconfirmed, with its own reason', async () => {
    const t = await lostThenProved('hidden');

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(1);
    expect(t.exchange.fills).toHaveLength(1);
    expect(await t.reload()).toMatchObject({
      status: 'unconfirmed',
      error: 'possible_trade',
      attempts: 1,
    });
    expect((await t.reload())?.completedAt).toBeDefined();
    // It asked about the account's trades from the moment of the send, in the order's own symbol.
    expect(t.exchange.tradeReads).toEqual([{ symbol: 'BTCUSDT', since: T0 }]);
  });

  it('stays that way: no later step, however long afterwards, sends it or changes it', async () => {
    const t = await lostThenProved('hidden');
    await runWhileUnfinished(t);

    for (let i = 0; i < 3; i += 1) {
      advance(UNCONFIRMED_AFTER_MS);
      await t.run();
    }

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });

  it('is put on the record - the security log and the error log - as an order that was sent and never confirmed', async () => {
    const t = await lostThenProved('hidden');

    await runWhileUnfinished(t);

    const entries = audits.filter((entry) => entry.action === 'connection.order_unconfirmed');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ metadata: { reason: 'possible_trade' } });
    expect(lines.join('\n')).toContain('An order was sent and its result was never confirmed');
  });

  it('is the same for a sell', async () => {
    const t = await lostThenProved('hidden', {
      side: 'sell',
      balances: { USDT: '0', BTC: '5' },
    });

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });

  it('is the same on the real market: the read goes to the exchange of the order’s own network', async () => {
    const t = await lostThenProved('hidden', { network: 'mainnet' });

    await runWhileUnfinished(t);

    expect(t.exchange.adapter.network).toBe('mainnet');
    expect(t.exchange.tradeReads).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });

  it('two workers at the same moment end it once', async () => {
    const t = await lostThenProved('hidden');
    await t.run();

    await Promise.all([t.run(), t.run(), t.run()]);

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
    expect(audits.filter((entry) => entry.action === 'connection.order_unconfirmed')).toHaveLength(
      1,
    );
  });
});

describe('a step that is no longer the one that sent the order', () => {
  it('writes nothing, logs nothing and tells nobody: another send of the order was recorded while it read the trades', async () => {
    const t = await lostThenProved('hidden');
    // While this step reads the trades, a newer send of the same order is recorded: what the step read of the order is stale.
    const read = vi.spyOn(t.exchange.adapter, 'getTradesSince').mockImplementation(async () => {
      await OrderModel.updateOne({ _id: t.order._id }, { $inc: { attempts: 1 } });
      return { trades: [{ exchangeOrderId: 'ex-1', side: 'buy' }], complete: true };
    });

    await t.run();
    read.mockRestore();

    expect(await t.reload()).toMatchObject({ status: 'submitted', attempts: 2 });
    expect(audits.filter((entry) => entry.action === 'connection.order_unconfirmed')).toHaveLength(
      0,
    );
    expect(lines.join('\n')).not.toContain('never confirmed');
    expect(await MailOutboxModel.countDocuments({ kind: 'order_unconfirmed' })).toBe(0);
  });
});

describe('an order the exchange never received', () => {
  it('is sent again - once, with the same id - when the account holds no trade of it', async () => {
    const t = await lostThenProved('never_placed');

    await runWhileUnfinished(t);

    expect(t.exchange.tradeReads).toHaveLength(1);
    expect(t.exchange.placements).toHaveLength(2);
    expect(new Set(t.exchange.placements.map((p) => p.clientOrderId)).size).toBe(1);
    expect(t.exchange.fills).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 2 });
  });

  it.each([
    ['of another size', { exchangeOrderId: 'manual-2' }],
    ['of the same side by an order we never made (the owner’s own)', {}],
  ])('is NOT sent again when the account holds a trade %s', async (_name, trade) => {
    const t = await lostThenProved('never_placed');
    holdTrade(t, trade);

    await runWhileUnfinished(t);

    // The quantity is not a criterion: a partial fill, or any size, may be this order. When in doubt, nothing is sent.
    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });

  it.each([
    ['on the other side', { side: 'sell' as const }],
    ['of another symbol', { symbol: 'ETHUSDT' }],
    ['from before the send', { at: new Date(T0.getTime() - 60_000) }],
  ])('is sent again when the only trade is %s', async (_name, trade) => {
    const t = await lostThenProved('never_placed');
    holdTrade(t, trade);

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(2);
    expect(t.exchange.fills).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'filled' });
  });

  it('is NOT sent again when the answer may be only part of the trades (a full page): it cannot be ruled out', async () => {
    const t = await lostThenProved('never_placed');
    t.exchange.tradesIncomplete = true;

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });
});

describe('the trades the bot already recorded are not the order', () => {
  /** An order of the same account that the bot already knows the end of. */
  const recordedOrder = async (
    t: Scene,
    exchangeOrderId: string,
    accountExchangeUid?: string,
    options: { symbol?: string; writtenAt?: Date } = {},
  ) => {
    const made = await OrderModel.create({
      signalId: new Types.ObjectId(),
      connectionId: t.order.connectionId,
      userId: t.order.userId,
      ...orderContextFixture({
        strategyId: t.order.strategyId,
        accountExchangeUid: accountExchangeUid ?? t.order.accountExchangeUid,
        network: t.order.network,
      }),
      exchange: t.order.exchange,
      symbol: options.symbol ?? 'BTCUSDT',
      side: 'buy',
      clientOrderId: `recorded-${exchangeOrderId}`,
      status: 'filled',
      exchangeOrderId,
    });
    // The scene's clock is not the database's: say when the record was last written, as the engine's clock reads it (just after the send).
    await OrderModel.updateOne(
      { _id: made._id },
      { $set: { updatedAt: options.writtenAt ?? new Date(T0.getTime() + 1_000) } },
      { timestamps: false },
    );
    return made;
  };

  it('a trade of an earlier order of the same account, which the bot recorded, does not stop the order', async () => {
    const t = await lostThenProved('never_placed');
    await recordedOrder(t, 'ex-earlier');
    holdTrade(t, { exchangeOrderId: 'ex-earlier' });

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(2);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 2 });
  });

  it('but one unknown trade among the recorded ones does', async () => {
    const t = await lostThenProved('never_placed');
    await recordedOrder(t, 'ex-earlier');
    holdTrade(t, { exchangeOrderId: 'ex-earlier' });
    holdTrade(t, { exchangeOrderId: 'ex-unknown' });

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });

  it('an order of ANOTHER account with the same number is no record of this one', async () => {
    const t = await lostThenProved('never_placed');
    await recordedOrder(t, 'ex-earlier', 'another-account');
    holdTrade(t, { exchangeOrderId: 'ex-earlier' });

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });

  it('but a record of ANOTHER symbol with the same number is not the order of this trade (an exchange numbers its orders for each symbol)', async () => {
    const t = await lostThenProved('never_placed');
    await recordedOrder(t, 'ex-earlier', undefined, { symbol: 'ETHUSDT' });
    holdTrade(t, { exchangeOrderId: 'ex-earlier' });

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });

  it('but a record last written long before the send is not the end of a trade of the window (a reset testnet starts its numbers again)', async () => {
    const t = await lostThenProved('never_placed');
    await recordedOrder(t, 'ex-earlier', undefined, {
      writtenAt: new Date(T0.getTime() - 60 * 60_000),
    });
    holdTrade(t, { exchangeOrderId: 'ex-earlier' });

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'possible_trade' });
  });

  it('a record written a little before the send still accounts for its trade (the clocks of the two sides differ)', async () => {
    const t = await lostThenProved('never_placed');
    await recordedOrder(t, 'ex-earlier', undefined, {
      writtenAt: new Date(T0.getTime() - 60_000),
    });
    holdTrade(t, { exchangeOrderId: 'ex-earlier' });

    await runWhileUnfinished(t);

    expect(t.exchange.placements).toHaveLength(2);
    expect(await t.reload()).toMatchObject({ status: 'filled' });
  });

  it('if the bot’s records cannot be read, nothing is sent: the order stays as it was', async () => {
    const t = await lostThenProved('never_placed');
    holdTrade(t, { exchangeOrderId: 'ex-earlier' });
    const find = vi.spyOn(OrderModel, 'find').mockImplementation(() => {
      throw new Error('the database is not answering');
    });

    await t.run().catch(() => undefined);
    find.mockRestore();

    expect(t.exchange.placements).toHaveLength(1);
    expect((await t.reload())?.status).toBe('submitted');
  });
});

describe('when the account’s trades cannot be read', () => {
  it('nothing is sent while the exchange does not answer, and the order is read again when it does', async () => {
    const t = await lostThenProved('never_placed');
    t.exchange.failTrades = true;

    await t.run();
    expect(t.exchange.placements).toHaveLength(1);
    expect((await t.reload())?.status).toBe('submitted');

    // Its exchange answers again, and says there is no trade: only now is the order sent again.
    t.exchange.failTrades = false;
    advance(10 * 60_000);
    await runWhileUnfinished(t, 8);

    expect(t.exchange.placements).toHaveLength(2);
    expect(t.exchange.fills).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 2 });
  });

  it('for another reason it is asked again soon, and nothing is sent', async () => {
    const t = await lostThenProved('never_placed');
    t.exchange.failTrades = true;
    t.exchange.failureReason = 'unknown';

    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    const order = await t.reload();
    expect(order?.status).toBe('submitted');
    expect(order?.nextAttemptAt).toEqual(
      new Date(T0.getTime() + NOT_FOUND_PROOF_MS + 1_000 + RECHECK_AFTER_MS),
    );
  });

  it('and if it never can be, the order ends unconfirmed after the hour - never sent', async () => {
    const t = await lostThenProved('never_placed');
    t.exchange.failTrades = true;
    t.exchange.failureReason = 'unknown';

    await t.run();
    advance(UNCONFIRMED_AFTER_MS);
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'could_not_ask' });
  });
});

describe('the trades are read only when the exchange has no such order and the proof time has passed', () => {
  it('not while the proof time has not passed', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'never_placed' }];
    await t.run();
    advance(2_000);

    await t.run();

    expect(t.exchange.tradeReads).toHaveLength(0);
    expect((await t.reload())?.status).toBe('submitted');
  });

  it('not when the exchange has the order: its own answer is the truth', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'reply_lost' }];
    await t.run();
    advance(NOT_FOUND_PROOF_MS + 1_000);

    await runWhileUnfinished(t);

    expect(t.exchange.tradeReads).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 1 });
  });

  it('not when the order was never sent', async () => {
    const t = await scene();

    await t.run();

    expect(t.exchange.tradeReads).toHaveLength(0);
    expect((await t.reload())?.status).toBe('filled');
  });
});

describe('the owner is told, once, by a mail in the outbox', () => {
  it('when an order is never sent again because a trade may be it', async () => {
    const t = await lostThenProved('hidden');

    await runWhileUnfinished(t);
    await t.run();
    await t.run();

    const order = await t.reload();
    const rows = await MailOutboxModel.find({}).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'order_unconfirmed',
      reason: 'possible_trade',
      userId: t.user._id,
      subjectId: order?._id,
      status: 'queued',
    });
  });

  it('once, however many workers end the order at the same moment', async () => {
    const t = await lostThenProved('hidden');
    await t.run();

    await Promise.all([t.run(), t.run(), t.run()]);

    expect(await MailOutboxModel.countDocuments({ kind: 'order_unconfirmed' })).toBe(1);
  });

  it('when the exchange could not be asked for an hour', async () => {
    const t = await lostThenProved('never_placed');
    t.exchange.failTrades = true;
    t.exchange.failureReason = 'unknown';
    await t.run();
    advance(UNCONFIRMED_AFTER_MS);

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'could_not_ask' });
    expect(await MailOutboxModel.find({}).lean()).toMatchObject([
      { kind: 'order_unconfirmed', reason: 'could_not_ask' },
    ]);
  });

  it('not for an order that is sent again, nor for one the exchange has', async () => {
    const sentAgain = await lostThenProved('never_placed');
    await runWhileUnfinished(sentAgain);
    const found = await scene();
    found.exchange.script = [{ type: 'reply_lost' }];
    await found.run();
    advance(NOT_FOUND_PROOF_MS + 1_000);
    await runWhileUnfinished(found);

    expect(await MailOutboxModel.countDocuments({})).toBe(0);
  });

  it('not when the bot was moved or deleted by its owner: that ending is their own doing', async () => {
    const t = await lostThenProved('hidden');
    await ConnectionModel.updateOne(
      { _id: t.bot._id },
      { 'account.exchangeUid': 'another-account' },
    );

    await runWhileUnfinished(t);

    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'account_changed' });
    expect(await MailOutboxModel.countDocuments({})).toBe(0);
  });
});

describe('after an order that may have traded, the bot goes on', () => {
  it('the next signal of the strategy is worked on as usual: the unconfirmed order does not hold the queue', async () => {
    const t = await lostThenProved('hidden');
    await runWhileUnfinished(t);
    expect((await t.reload())?.status).toBe('unconfirmed');
    const next = await seedSignal(t.strategy._id, {
      action: 'sell',
      receivedAt: new Date(T0.getTime() + 60_000),
      status: 'processing',
    });
    advance(5 * 60_000);
    await fanOutSignal({ signal: next, now });

    await t.run();
    await t.run();

    const orders = await OrderModel.find({ connectionId: t.bot._id })
      .sort({ signalReceivedAt: 1 })
      .lean();
    expect(orders.map((order) => [order.side, order.status])).toEqual([
      ['buy', 'unconfirmed'],
      ['sell', 'filled'],
    ]);
  });
});
