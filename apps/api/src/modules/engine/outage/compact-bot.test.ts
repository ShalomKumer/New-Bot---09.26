import { Types } from 'mongoose';
import { beforeEach, describe, expect, it } from 'vitest';
import type { OrderSide } from '@app/shared';
import { ConnectionModel, OrderModel } from '../../../platform/db/models.js';
import { orderContextFixture } from '../../../test/engine-fixtures.js';
import {
  connectionAccountFixture,
  createTestLogger,
  createTestEnv,
  useMemoryMongo,
} from '../../../test/helpers.js';
import { compactBot, needsSettling } from './compact-bot.js';

useMemoryMongo();

const logger = createTestLogger(createTestEnv());
const NOW = new Date('2026-06-01T12:00:00Z');
const BOT = new Types.ObjectId();

beforeEach(async () => {
  await OrderModel.syncIndexes();
  // The bot the orders were made for, on the account they were made for.
  await ConnectionModel.create({
    _id: BOT,
    userId: new Types.ObjectId(),
    botId: new Types.ObjectId(),
    mode: 'auto',
    account: connectionAccountFixture({ exchangeUid: 'fixture-uid' }),
  });
});

/** An order of the bot for the `n`th signal. */
const order = (n: number, side: OrderSide, status: 'pending' | 'held' | 'submitted' = 'pending') =>
  OrderModel.create({
    ...orderContextFixture({ signalReceivedAt: new Date(NOW.getTime() - (10 - n) * 60_000) }),
    signalId: new Types.ObjectId(),
    connectionId: BOT,
    userId: new Types.ObjectId(),
    exchange: 'binance',
    symbol: 'BTCUSDT',
    side,
    clientOrderId: `compact-${String(n)}`,
    status,
  });

const reload = async (id: Types.ObjectId) => (await OrderModel.findById(id).lean())!;
const settle = (marketAnswers: boolean) =>
  compactBot({ connectionId: BOT, marketAnswers, now: NOW, logger });

describe('while the market answers', () => {
  it('pairs only what waits for its owner: two orders after it that are simply waiting their turn both run', async () => {
    const held = await order(1, 'buy', 'held');
    const buy = await order(2, 'buy');
    const sell = await order(3, 'sell');

    await settle(true);

    expect(await reload(held._id)).toMatchObject({ status: 'skipped', skipReason: 'replaced' });
    expect((await reload(buy._id)).status).toBe('pending');
    expect((await reload(sell._id)).status).toBe('pending');
  });

  it('pairs a newer order that waits for its owner with the older one that was never sent', async () => {
    const buy = await order(1, 'buy');
    const sell = await order(2, 'sell', 'held');

    await settle(true);

    expect((await reload(buy._id)).skipReason).toBe('cancelled_out');
    expect((await reload(sell._id)).skipReason).toBe('cancelled_out');
  });

  it('has nothing to settle in normal operation, and says so from the orders alone', async () => {
    await order(1, 'buy');
    await order(2, 'sell');

    expect(await needsSettling(BOT)).toBe(false);
  });
});

describe('while the market does not answer', () => {
  it('walks everything that was not sent: three alerts leave only what the last one asks', async () => {
    const first = await order(1, 'buy');
    const second = await order(2, 'sell');
    const third = await order(3, 'buy');

    await settle(false);

    expect((await reload(first._id)).skipReason).toBe('cancelled_out');
    expect((await reload(second._id)).skipReason).toBe('cancelled_out');
    expect((await reload(third._id)).status).toBe('pending');
  });

  it('never touches an order that may exist on the exchange', async () => {
    const sent = await order(1, 'buy', 'submitted');
    const sell = await order(2, 'sell');

    await settle(false);

    expect((await reload(sent._id)).status).toBe('submitted');
    expect((await reload(sell._id)).status).toBe('pending');
  });

  it('changes nothing when run again', async () => {
    await order(1, 'buy');
    const newer = await order(2, 'buy');

    await settle(false);
    await settle(false);

    expect((await reload(newer._id)).status).toBe('pending');
    expect(await OrderModel.countDocuments({ skipReason: 'replaced' })).toBe(1);
  });
});
