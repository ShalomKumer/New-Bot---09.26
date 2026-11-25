import { describe, expect, it, vi } from 'vitest';
import { clientOrderIdFor } from '../../orders/client-order-id.js';
import {
  OrderModel,
  SignalModel,
  BotModel,
  ConnectionModel,
  UserModel,
} from '../../../platform/db/models.js';
import { seedBot, seedSignal, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { ORDER_VALIDITY_MS } from '../engine.constants.js';
import { fanOutSignal } from './fan-out-signal.js';

useMemoryMongo();

const NOW = new Date('2026-06-01T12:00:00Z');
const receivedAt = new Date('2026-06-01T11:59:00Z');
const before = new Date('2026-06-01T11:00:00Z');

/** A strategy with one signal and one automatic bot of someone in good standing, made BEFORE the signal. */
const setup = async () => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  const bot = await seedBot({ userId: user._id, strategyId: strategy._id, createdAt: before });
  const signal = await seedSignal(strategy._id, { receivedAt, status: 'processing' });
  return { strategy, user, bot, signal };
};

const ordersOf = () => OrderModel.find({}).lean();

describe('fanOutSignal', () => {
  it('writes one pending order for the bot, with everything the worker needs to run it later', async () => {
    const { strategy, user, bot, signal } = await setup();

    const result = await fanOutSignal({ signal, now: () => NOW });

    expect(result).toMatchObject({ ordersCreated: 1, deferred: false });
    const [order] = await ordersOf();
    expect(order).toMatchObject({
      signalId: signal._id,
      connectionId: bot._id,
      userId: user._id,
      strategyId: strategy._id,
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      type: 'market',
      status: 'pending',
      attempts: 0,
      accountExchangeUid: bot.account.exchangeUid,
      network: bot.account.network,
      accountLabel: bot.account.label,
      clientOrderId: clientOrderIdFor(signal._id.toString(), bot._id.toString()),
    });
    expect(order?.signalReceivedAt).toEqual(receivedAt);
    expect(order?.notAfter).toEqual(new Date(receivedAt.getTime() + ORDER_VALIDITY_MS));
    expect(order?.nextAttemptAt).toBeUndefined();
    const done = await SignalModel.findById(signal._id);
    expect(done?.status).toBe('completed');
    expect(done?.processedAt).toEqual(NOW);
  });

  it('makes the order of a sell the same way, with the side of the signal', async () => {
    const { strategy, user } = await setup();
    const other = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      createdAt: before,
    });
    const sell = await seedSignal(strategy._id, {
      action: 'sell',
      receivedAt,
      status: 'processing',
    });

    await fanOutSignal({ signal: sell, now: () => NOW });

    const sells = await OrderModel.find({ signalId: sell._id });
    expect(sells).toHaveLength(2);
    expect(sells.every((order) => order.side === 'sell')).toBe(true);
    expect(user).toBeDefined();
    expect(other).toBeDefined();
  });

  it('writes nothing twice when it runs again for the same signal', async () => {
    const { signal } = await setup();

    await fanOutSignal({ signal, now: () => NOW });
    const second = await fanOutSignal({ signal, now: () => NOW });

    expect(second).toMatchObject({ ordersCreated: 0, deferred: false });
    expect(await ordersOf()).toHaveLength(1);
  });

  it('gives an order to every eligible bot of the strategy and to nobody of another one', async () => {
    const { strategy, signal } = await setup();
    const second = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      createdAt: before,
    });
    const elsewhere = await seedStrategy();
    await seedBot({ userId: (await seedUser())._id, strategyId: elsewhere._id, createdAt: before });

    const result = await fanOutSignal({ signal, now: () => NOW });

    expect(result.ordersCreated).toBe(2);
    expect((await ordersOf()).map((order) => order.connectionId.toString()).sort()).toContain(
      second._id.toString(),
    );
  });

  describe('a bot that may not trade this signal gets no order', () => {
    const cases: Array<
      [string, (ids: { strategyId: unknown; botId: unknown; userId: unknown }) => Promise<void>]
    > = [
      [
        'the strategy is not active',
        async ({ strategyId }) =>
          void (await BotModel.updateOne({ _id: strategyId }, { status: 'paused' })),
      ],
      [
        'the bot is paused',
        async ({ botId }) =>
          void (await ConnectionModel.updateOne({ _id: botId }, { status: 'paused' })),
      ],
      [
        'the bot is disabled',
        async ({ botId }) =>
          void (await ConnectionModel.updateOne({ _id: botId }, { status: 'disabled' })),
      ],
      [
        'its account is not usable',
        async ({ botId }) =>
          void (await ConnectionModel.updateOne({ _id: botId }, { 'account.isUsable': false })),
      ],
      [
        'its owner is suspended',
        async ({ userId }) =>
          void (await UserModel.updateOne({ _id: userId }, { status: 'suspended' })),
      ],
      [
        'its owner is closing the account',
        async ({ userId }) =>
          void (await UserModel.updateOne({ _id: userId }, { status: 'closing' })),
      ],
      [
        'it has no mode yet',
        async ({ botId }) =>
          void (await ConnectionModel.updateOne({ _id: botId }, { $unset: { mode: 1 } })),
      ],
      [
        'it is manual (it gets a proposal, never an order)',
        async ({ botId }) =>
          void (await ConnectionModel.updateOne({ _id: botId }, { mode: 'manual' })),
      ],
      [
        'it was made after the signal came',
        async ({ botId }) =>
          void (await ConnectionModel.collection.updateOne(
            { _id: botId as never },
            { $set: { createdAt: new Date(receivedAt.getTime() + 1_000) } },
          )),
      ],
      [
        'it was made at the very moment the signal came',
        async ({ botId }) =>
          void (await ConnectionModel.collection.updateOne(
            { _id: botId as never },
            { $set: { createdAt: receivedAt } },
          )),
      ],
    ];

    it.each(cases)('when %s', async (_name, spoil) => {
      const { strategy, user, bot, signal } = await setup();
      await spoil({ strategyId: strategy._id, botId: bot._id, userId: user._id });

      const result = await fanOutSignal({ signal, now: () => NOW });

      expect(result).toMatchObject({ ordersCreated: 0, deferred: false });
      expect(await ordersOf()).toHaveLength(0);
      // The signal is still over: nobody was left out by accident, so it is not given back.
      expect((await SignalModel.findById(signal._id))?.status).toBe('completed');
    });
  });

  it('does not ask whether the owner accepted the newest documents: the bot keeps trading and the site keeps asking (decided 2026-11-23)', async () => {
    const strategy = await seedStrategy();
    const user = await seedUser({ termsVersion: '2000-01-01', privacyVersion: '2000-01-01' });
    await seedBot({ userId: user._id, strategyId: strategy._id, createdAt: before });
    const signal = await seedSignal(strategy._id, { receivedAt, status: 'processing' });

    const result = await fanOutSignal({ signal, now: () => NOW });

    expect(result.ordersCreated).toBe(1);
  });
});

describe('when an order of the signal is written by someone else at the same moment', () => {
  it('ignores a write that failed only because the order is already there, and completes the signal', async () => {
    const { signal } = await setup();
    const clash = vi
      .spyOn(OrderModel, 'bulkWrite')
      .mockRejectedValueOnce({ writeErrors: [{ code: 11000 }, { code: 11000 }] });

    const result = await fanOutSignal({ signal, now: () => NOW });
    clash.mockRestore();

    expect(result).toMatchObject({ ordersCreated: 0, deferred: false });
    expect((await SignalModel.findById(signal._id))?.status).toBe('completed');
  });

  it('does not hide any other failure: the signal is left for the reaper', async () => {
    const { signal } = await setup();
    const broken = vi.spyOn(OrderModel, 'bulkWrite').mockRejectedValueOnce(new Error('db down'));

    await expect(fanOutSignal({ signal, now: () => NOW })).rejects.toThrow('db down');
    broken.mockRestore();

    expect((await SignalModel.findById(signal._id))?.status).toBe('processing');
  });

  it('does not hide a failure that is only partly "already there"', async () => {
    const { signal } = await setup();
    const mixed = vi
      .spyOn(OrderModel, 'bulkWrite')
      .mockRejectedValueOnce({ writeErrors: [{ code: 11000 }, { code: 121 }] });

    await expect(fanOutSignal({ signal, now: () => NOW })).rejects.toBeDefined();
    mixed.mockRestore();
  });
});
