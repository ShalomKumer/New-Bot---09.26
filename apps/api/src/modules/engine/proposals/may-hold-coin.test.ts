import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import type { OrderSide, OrderStatus } from '@app/shared';
import { OrderModel } from '../../../platform/db/models.js';
import { seedBot, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { botMayHoldCoin, type BotAccount } from './may-hold-coin.js';

useMemoryMongo();

const BASE = new Date('2026-06-01T12:00:00Z');
const at = (minutes: number): Date => new Date(BASE.getTime() + minutes * 60_000);

let counter = 0;

/** A manual bot on a strategy, and its account as `botMayHoldCoin` takes it. */
const scene = async () => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  const connection = await seedBot({
    userId: user._id,
    strategyId: strategy._id,
    mode: 'manual',
    createdAt: new Date(BASE.getTime() - 3_600_000),
  });
  const account: BotAccount = {
    connectionId: connection._id,
    exchange: connection.account.exchange,
    network: connection.account.network,
    exchangeUid: connection.account.exchangeUid,
  };
  /** An order of this bot in `status`, made for a signal received `minutes` after BASE; `overrides` move it elsewhere (another symbol, account...). */
  const order = (
    side: OrderSide,
    status: OrderStatus,
    minutes: number,
    overrides: Record<string, unknown> = {},
  ) => {
    counter += 1;
    return OrderModel.create({
      signalId: new Types.ObjectId(),
      connectionId: connection._id,
      userId: user._id,
      strategyId: strategy._id,
      exchange: account.exchange,
      network: account.network,
      symbol: 'BTCUSDT',
      side,
      clientOrderId: `may-hold-coin-${String(counter)}`,
      status,
      signalReceivedAt: at(minutes),
      notAfter: at(minutes + 10),
      accountExchangeUid: account.exchangeUid,
      accountLabel: connection.account.label,
      ...overrides,
    });
  };
  const mayHold = (before: Date = at(60), symbol = 'BTCUSDT') =>
    botMayHoldCoin({ bot: account, symbol, before });
  return { strategy, user, connection, account, order, mayHold };
};

describe('botMayHoldCoin - what the bot bought', () => {
  it('is false for a bot with no order at all', async () => {
    const { mayHold } = await scene();
    expect(await mayHold()).toBe(false);
  });

  it.each<OrderStatus>(['filled', 'partially_filled', 'unconfirmed', 'submitted'])(
    'is true when the newest order is a buy that reached the exchange (%s)',
    async (status) => {
      const { order, mayHold } = await scene();
      await order('buy', status, 0);
      expect(await mayHold()).toBe(true);
    },
  );

  it.each<OrderStatus>(['pending', 'held', 'rejected', 'failed', 'skipped'])(
    'is false when the only buy never reached the exchange (%s): it says nothing about what the account holds',
    async (status) => {
      const { order, mayHold } = await scene();
      await order('buy', status, 0);
      expect(await mayHold()).toBe(false);
    },
  );

  it('does not let a buy that never reached the exchange hide an older one that did: the older filled buy still counts', async () => {
    const { order, mayHold } = await scene();
    await order('buy', 'filled', 0);
    await order('buy', 'held', 10);
    expect(await mayHold()).toBe(true);
  });
});

describe('botMayHoldCoin - what the bot sold', () => {
  it('is false when the newest order is a sell that was filled in full: the position is closed', async () => {
    const { order, mayHold } = await scene();
    await order('buy', 'filled', 0);
    await order('sell', 'filled', 10);
    expect(await mayHold()).toBe(false);
  });

  it.each<OrderStatus>(['partially_filled', 'unconfirmed', 'submitted'])(
    'is true when the newest order is a sell that may not have finished selling (%s)',
    async (status) => {
      const { order, mayHold } = await scene();
      await order('buy', 'filled', 0);
      await order('sell', status, 10);
      expect(await mayHold()).toBe(true);
    },
  );

  it('reads a buy AFTER a filled sell as holding again', async () => {
    const { order, mayHold } = await scene();
    await order('buy', 'filled', 0);
    await order('sell', 'filled', 10);
    await order('buy', 'filled', 20);
    expect(await mayHold()).toBe(true);
  });

  it('goes by the order of the SIGNALS, not by when the orders were written: a late-written older buy does not reopen a closed position', async () => {
    const { order, mayHold } = await scene();
    await order('sell', 'filled', 10);
    // Written after the sell, but for an earlier signal.
    await order('buy', 'filled', 0);
    expect(await mayHold()).toBe(false);
  });
});

describe('botMayHoldCoin - only what is this bot, this account, this symbol and this time', () => {
  it('ignores an order from a signal later than the one asked about', async () => {
    const { order, mayHold } = await scene();
    await order('buy', 'filled', 30);
    expect(await mayHold(at(10))).toBe(false);
    expect(await mayHold(at(30))).toBe(true);
  });

  it('ignores another symbol', async () => {
    const { order, mayHold } = await scene();
    await order('buy', 'filled', 0, { symbol: 'ETHUSDT' });
    expect(await mayHold()).toBe(false);
    expect(await mayHold(at(60), 'ETHUSDT')).toBe(true);
  });

  it('ignores an order made for an account the bot has left', async () => {
    const { order, mayHold } = await scene();
    await order('buy', 'filled', 0, { accountExchangeUid: 'the-old-sub-account' });
    expect(await mayHold()).toBe(false);
  });

  it('ignores the other market of the same account number (testnet and mainnet are apart)', async () => {
    const { order, mayHold, account } = await scene();
    await order('buy', 'filled', 0, {
      network: account.network === 'mainnet' ? 'testnet' : 'mainnet',
    });
    expect(await mayHold()).toBe(false);
  });

  it("ignores another bot's orders", async () => {
    const { order, mayHold, strategy } = await scene();
    const other = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'manual',
    });
    await order('buy', 'filled', 0, { connectionId: other._id });
    expect(await mayHold()).toBe(false);
  });
});
