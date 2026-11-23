import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import type { PlacedOrder } from '../../../exchanges/exchange-order.types.js';
import { OrderModel } from '../../../platform/db/models.js';
import { orderContextFixture } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import {
  endOrder,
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
    });

    expect(result).toBe('written');
    expect((await OrderModel.findById(order._id))?.toObject()).toMatchObject({
      status: 'submitted',
      attempts: 1,
      submittedAt: FIRST_SEND,
      requestedQuoteQuantity: '100',
    });
  });

  it('refuses an order that is no longer pending: nothing may be sent for it', async () => {
    const order = await makeOrder({ status: 'submitted', attempts: 1, submittedAt: FIRST_SEND });

    const result = await writeIntent({
      order,
      now: SECOND_SEND,
      requested: { requestedQuoteQuantity: '100' },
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
