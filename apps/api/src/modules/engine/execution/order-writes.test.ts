import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import type { PlacedOrder } from '../../../exchanges/exchange-order.types.js';
import { OrderModel } from '../../../platform/db/models.js';
import { orderContextFixture } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import {
  endOrder,
  holdPendingOrder,
  holdRefusedOrder,
  rescheduleOrder,
  returnToPending,
  settleOrder,
  writeIntent,
} from './order-writes.js';

useMemoryMongo();

const FIRST_SEND = new Date('2026-06-01T12:00:00Z');
const SECOND_SEND = new Date('2026-06-01T12:01:00Z');
const LATER = new Date('2026-06-01T12:05:00Z');

let counter = 0;
const makeOrder = (overrides: Record<string, unknown> = {}) => {
  counter += 1;
  return OrderModel.create({
    signalId: new Types.ObjectId(),
    connectionId: new Types.ObjectId(),
    userId: new Types.ObjectId(),
    ...orderContextFixture(),
    exchange: 'binance',
    symbol: 'BTCUSDT',
    side: 'buy',
    clientOrderId: `write-test-${String(counter)}`,
    ...overrides,
  });
};

const ADA_USDT = { baseAsset: 'ADA', quoteAsset: 'USDT' } as const;

const filled: PlacedOrder = {
  exchangeOrderId: 'ex-1',
  clientOrderId: 'x',
  symbol: 'BTCUSDT',
  side: 'buy',
  state: 'filled',
  executedQuantity: '10',
  executedQuoteAmount: '10',
  averagePrice: '1',
  commissions: [],
};

describe('writeIntent', () => {
  it('marks a pending order as sent, counts the send and keeps what was asked for', async () => {
    const order = await makeOrder();

    const result = await writeIntent({
      order,
      now: FIRST_SEND,
      requested: { requestedQuoteQuantity: '100' },
      assets: ADA_USDT,
    });

    expect(result).toBe('written');
    expect((await OrderModel.findById(order._id))?.toObject()).toMatchObject({
      status: 'submitted',
      attempts: 1,
      submittedAt: FIRST_SEND,
      requestedQuoteQuantity: '100',
      baseAsset: 'ADA',
      quoteAsset: 'USDT',
    });
  });

  it('writes the coins of the symbol on a send, and writes nothing for an order it refuses', async () => {
    const moved = await makeOrder({ status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });

    await writeIntent({
      order: moved,
      now: SECOND_SEND,
      requested: { requestedQuantity: '5' },
      assets: ADA_USDT,
    });

    expect((await OrderModel.findById(moved._id))?.toObject()).not.toHaveProperty('baseAsset');
  });

  it('refuses an order that is no longer pending: nothing may be sent for it', async () => {
    const order = await makeOrder({ status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });

    const result = await writeIntent({
      order,
      now: SECOND_SEND,
      requested: { requestedQuoteQuantity: '100' },
      assets: ADA_USDT,
    });

    expect(result).toBe('lost');
    expect((await OrderModel.findById(order._id))?.submittedAt).toEqual(FIRST_SEND);
  });

  it('refuses when the order moved on since the worker read it (its count of sends is not the one it saw)', async () => {
    const order = await makeOrder({ attempts: 2 });

    const result = await writeIntent({
      order: { _id: order._id, attempts: 1 },
      now: SECOND_SEND,
      requested: { requestedQuoteQuantity: '100' },
      assets: ADA_USDT,
    });

    expect(result).toBe('lost');
    expect((await OrderModel.findById(order._id))?.status).toBe('pending');
  });

  it('refuses when the bot already has an order in flight: the database allows one', async () => {
    const connectionId = new Types.ObjectId();
    await makeOrder({ connectionId, status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });
    const second = await makeOrder({ connectionId });

    const result = await writeIntent({
      order: second,
      now: SECOND_SEND,
      requested: { requestedQuoteQuantity: '100' },
      assets: ADA_USDT,
    });

    expect(result).toBe('conflict');
    expect((await OrderModel.findById(second._id))?.status).toBe('pending');
  });
});

/**
 * A worker stalls past its lock (a database failover, a machine that slept). Another worker takes the bot, waits out the proof time and
 * sends the order again: the order is `submitted` for the SECOND time. The first worker wakes up holding what it read at the FIRST send,
 * and every write it makes must name that send - so none of them touches the newer one.
 */
describe('a worker that read an older send cannot move a newer one', () => {
  const newerSendOf = () =>
    makeOrder({ status: 'submitted', attempts: 2, submittedAt: SECOND_SEND, nextAttemptAt: LATER });
  const olderRead = (order: { _id: Types.ObjectId }) => ({
    _id: order._id,
    attempts: 1,
    submittedAt: FIRST_SEND,
  });

  it('cannot send the order back to pending', async () => {
    const order = await newerSendOf();

    expect(await returnToPending(olderRead(order))).toBe(false);

    const after = await OrderModel.findById(order._id);
    expect(after).toMatchObject({ status: 'submitted', attempts: 2 });
    expect(after?.submittedAt).toEqual(SECOND_SEND);
  });

  it('cannot reschedule it', async () => {
    const order = await newerSendOf();

    expect(await rescheduleOrder(olderRead(order), 'submitted', new Date(0))).toBe(false);

    expect((await OrderModel.findById(order._id))?.nextAttemptAt).toEqual(LATER);
  });

  it('cannot end it', async () => {
    const order = await newerSendOf();

    expect(
      await endOrder(olderRead(order), 'submitted', { status: 'unconfirmed', error: 'x' }, LATER),
    ).toBe(false);

    expect((await OrderModel.findById(order._id))?.status).toBe('submitted');
  });

  it('cannot write a result on it', async () => {
    const order = await newerSendOf();

    expect(await settleOrder(olderRead(order), filled, 'filled', LATER)).toBe(false);

    const after = await OrderModel.findById(order._id);
    expect(after?.status).toBe('submitted');
    expect(after?.executedQuantity).toBeUndefined();
  });

  it('is also stopped by the time of the send alone, when the count of sends happens to be the same', async () => {
    const order = await newerSendOf();

    expect(await returnToPending({ _id: order._id, attempts: 2, submittedAt: FIRST_SEND })).toBe(
      false,
    );

    expect((await OrderModel.findById(order._id))?.status).toBe('submitted');
  });

  it('can do all of it when what it read is the send the order is in', async () => {
    const order = await newerSendOf();
    const current = { _id: order._id, attempts: 2, submittedAt: SECOND_SEND };

    expect(await rescheduleOrder(current, 'submitted', new Date(0))).toBe(true);
    expect(await returnToPending(current)).toBe(true);
    expect((await OrderModel.findById(order._id))?.status).toBe('pending');
  });

  it('can write the result of the send it made', async () => {
    const order = await newerSendOf();

    expect(
      await settleOrder(
        { _id: order._id, attempts: 2, submittedAt: SECOND_SEND },
        filled,
        'filled',
        LATER,
      ),
    ).toBe(true);

    expect(await OrderModel.findById(order._id)).toMatchObject({
      status: 'filled',
      executedQuantity: '10',
    });
  });
});

describe('settleOrder keeps every commission of the fill', () => {
  it('writes one entry per asset and keeps the first as `commission`', async () => {
    const order = await makeOrder({ status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });
    const placed: PlacedOrder = {
      ...filled,
      commissions: [
        { asset: 'ADA', amount: '0.01' },
        { asset: 'BNB', amount: '0.0002' },
      ],
    };

    expect(
      await settleOrder(
        { _id: order._id, attempts: 1, submittedAt: FIRST_SEND },
        placed,
        'filled',
        LATER,
      ),
    ).toBe(true);

    const stored = (await OrderModel.findById(order._id))?.toObject();
    expect(stored?.commission).toEqual({ asset: 'ADA', amount: '0.01' });
    expect(stored?.commissions).toEqual([
      { asset: 'ADA', amount: '0.01' },
      { asset: 'BNB', amount: '0.0002' },
    ]);
  });

  it('writes no commissions when the exchange reported none', async () => {
    const order = await makeOrder({ status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });

    await settleOrder(
      { _id: order._id, attempts: 1, submittedAt: FIRST_SEND },
      filled,
      'filled',
      LATER,
    );

    const stored = (await OrderModel.findById(order._id))?.toObject();
    expect(stored).not.toHaveProperty('commissions');
    expect(stored).not.toHaveProperty('commission.amount');
  });
});

describe('a write for an order that was erased writes nothing', () => {
  it('does not bring the order back', async () => {
    const order = await makeOrder({ status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });
    await OrderModel.deleteOne({ _id: order._id });

    expect(
      await settleOrder(
        { _id: order._id, attempts: 1, submittedAt: FIRST_SEND },
        filled,
        'filled',
        LATER,
      ),
    ).toBe(false);
    expect(await OrderModel.countDocuments({})).toBe(0);
  });
});

describe('handing an order to its owner writes why, in the same update', () => {
  it.each(['too_old', 'owner_decides', 'exchange_failures', 'unwatched'] as const)(
    'holds a pending order for %s and clears what it waited through',
    async (reason) => {
      const order = await makeOrder({
        nextAttemptAt: LATER,
        releasedAt: LATER,
        unconfirmedFrom: LATER,
        outageStartedAt: FIRST_SEND,
        outageWentDown: true,
        outageUnwatched: true,
      });

      expect(await holdPendingOrder(order, reason, LATER)).toBe(true);

      const after = (await OrderModel.findById(order._id))!.toObject();
      expect(after).toMatchObject({ status: 'held', heldAt: LATER, heldReason: reason });
      expect(after.nextAttemptAt).toBeUndefined();
      expect(after.releasedAt).toBeUndefined();
      expect(after.unconfirmedFrom).toBeUndefined();
      expect(after.outageStartedAt).toBeUndefined();
      expect(after.outageWentDown).toBeUndefined();
      expect(after.outageUnwatched).toBeUndefined();
    },
  );

  it('does not hold a sent order for an exchange that did not answer: only a pending one', async () => {
    const order = await makeOrder({ status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });

    expect(await holdPendingOrder(order, 'exchange_failures', LATER)).toBe(false);

    expect((await OrderModel.findById(order._id))?.status).toBe('submitted');
  });

  it('holds a pending order the exchange refused for its key, with the key as the reason', async () => {
    const order = await makeOrder();

    expect(await holdRefusedOrder(order, 'pending', LATER)).toBe(true);

    expect((await OrderModel.findById(order._id))!.toObject()).toMatchObject({
      status: 'held',
      heldAt: LATER,
      heldReason: 'key_rejected',
    });
  });

  it('holds a SENT order the exchange refused for its key: the refusal proves no order exists', async () => {
    const order = await makeOrder({
      status: 'submitted',
      attempts: 1,
      submittedAt: FIRST_SEND,
      nextAttemptAt: LATER,
      outageStartedAt: FIRST_SEND,
    });

    expect(await holdRefusedOrder(order, 'submitted', LATER)).toBe(true);

    const after = (await OrderModel.findById(order._id))!.toObject();
    expect(after).toMatchObject({ status: 'held', heldReason: 'key_rejected', attempts: 1 });
    expect(after.nextAttemptAt).toBeUndefined();
    expect(after.outageStartedAt).toBeUndefined();
  });

  it('holds nothing when the order is not in the state the worker read', async () => {
    const sent = await makeOrder({ status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });
    const finished = await makeOrder({ status: 'filled', attempts: 1, submittedAt: FIRST_SEND });
    const newerSend = await makeOrder({
      status: 'submitted',
      attempts: 2,
      submittedAt: SECOND_SEND,
    });

    // Read as `pending`, but it was sent meanwhile.
    expect(await holdRefusedOrder(sent, 'pending', LATER)).toBe(false);
    // Already over.
    expect(await holdRefusedOrder(finished, 'submitted', LATER)).toBe(false);
    // A worker that read the first send cannot hold the second one.
    expect(
      await holdRefusedOrder(
        { _id: newerSend._id, attempts: 2, submittedAt: FIRST_SEND },
        'submitted',
        LATER,
      ),
    ).toBe(false);

    expect((await OrderModel.findById(sent._id))?.status).toBe('submitted');
    expect((await OrderModel.findById(finished._id))?.status).toBe('filled');
    expect((await OrderModel.findById(newerSend._id))?.status).toBe('submitted');
  });
});
