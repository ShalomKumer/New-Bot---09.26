import { describe, expect, it, vi } from 'vitest';
import { createExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import { OrderModel, SignalModel } from '../../platform/db/models.js';
import { createLogger } from '../../platform/logger.js';
import {
  seedBot,
  seedSignal,
  seedStrategy,
  seedUser,
  testEncryptionKey,
} from '../../test/engine-fixtures.js';
import { createFakeExchange } from '../../test/fake-exchange.js';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../test/helpers.js';
import type { AuditService } from '../audit/audit.service.js';
import { SIGNAL_LOCK_MS } from './engine.constants.js';
import { fanOutSignal } from './fan-out/fan-out-signal.js';
import { createEngineLoop, runTick, type EngineDependencies } from './worker-loop.js';

useMemoryMongo();

const logger = createTestLogger(createTestEnv());
const audit: AuditService = { record: () => undefined, recordStrict: () => Promise.resolve() };

const depsFor = (
  exchange = createFakeExchange(),
  now: () => Date = () => new Date(),
): EngineDependencies => ({
  adapters: createExchangeAdapterRegistry([exchange.adapter]),
  encryptionKey: testEncryptionKey(),
  logger,
  audit,
  workerId: 'test-worker',
  now,
});

describe('runTick', () => {
  it('takes a signal from the queue to a filled order in one tick, for the bot that may trade it', async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    const user = await seedUser();
    const bot = await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      createdAt: new Date(Date.now() - 3_600_000),
    });
    const signal = await seedSignal(strategy._id, { receivedAt: new Date(Date.now() - 30_000) });

    const result = await runTick(depsFor(exchange));

    expect(result).toEqual({ signals: 1, bots: 1 });
    expect((await SignalModel.findById(signal._id))?.status).toBe('completed');
    const order = await OrderModel.findOne({ connectionId: bot._id });
    expect(order?.status).toBe('filled');
    expect(exchange.placements).toHaveLength(1);
  });

  it('does nothing when there is nothing to do', async () => {
    expect(await runTick(depsFor())).toEqual({ signals: 0, bots: 0 });
  });

  it('gives back a signal whose worker went quiet, and fans it out in the same tick', async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    const user = await seedUser();
    await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      createdAt: new Date(Date.now() - 3_600_000),
    });
    const stuck = await seedSignal(strategy._id, {
      receivedAt: new Date(Date.now() - 30_000),
      status: 'processing',
      attempts: 1,
      lockedAt: new Date(Date.now() - SIGNAL_LOCK_MS - 1_000),
      lockedBy: 'dead-worker',
    });

    const result = await runTick(depsFor(exchange));

    expect(result.signals).toBe(1);
    expect((await SignalModel.findById(stuck._id))?.status).toBe('completed');
    expect(exchange.placements).toHaveLength(1);
  });

  it('fans the signals out in the order they came, oldest first', async () => {
    const strategy = await seedStrategy();
    const user = await seedUser();
    await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      createdAt: new Date(Date.now() - 3_600_000),
    });
    const buy = await seedSignal(strategy._id, {
      action: 'buy',
      receivedAt: new Date(Date.now() - 50_000),
    });
    const sell = await seedSignal(strategy._id, {
      action: 'sell',
      receivedAt: new Date(Date.now() - 20_000),
    });

    await runTick(depsFor());

    const buyOrder = await OrderModel.findOne({ signalId: buy._id });
    const sellOrder = await OrderModel.findOne({ signalId: sell._id });
    expect(buyOrder).not.toBeNull();
    expect(sellOrder).not.toBeNull();
    // The buy is the head of the bot's queue, so it traded first; the sell goes on the next tick.
    expect(buyOrder?.status).toBe('filled');
    expect(sellOrder?.status).toBe('pending');
  });

  it('goes on to the orders when a signal cannot be fanned out, and leaves that signal for the reaper', async () => {
    const strategy = await seedStrategy();
    const user = await seedUser();
    await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      createdAt: new Date(Date.now() - 3_600_000),
    });
    const signal = await seedSignal(strategy._id, { receivedAt: new Date(Date.now() - 30_000) });
    const broken = vi
      .spyOn(OrderModel, 'bulkWrite')
      .mockRejectedValueOnce(new Error('the database went away'));

    const result = await runTick(depsFor());
    broken.mockRestore();

    expect(result.signals).toBe(0);
    const left = await SignalModel.findById(signal._id);
    expect(left?.status).toBe('processing');
    expect(left?.attempts).toBe(1);
  });
});

describe('runTick when a stage fails', () => {
  const sentOrder = async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    const user = await seedUser();
    await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      createdAt: new Date(Date.now() - 3_600_000),
    });
    const signal = await seedSignal(strategy._id, {
      receivedAt: new Date(Date.now() - 60_000),
      status: 'processing',
    });
    await fanOutSignal({ signal, now: () => new Date() });
    const order = (await OrderModel.findOne({ signalId: signal._id }))!;
    // The order was sent and the worker died: the exchange has it.
    await OrderModel.updateOne(
      { _id: order._id },
      { status: 'submitted', submittedAt: new Date(Date.now() - 5_000), attempts: 1 },
    );
    exchange.orders.set(order.clientOrderId, {
      exchangeOrderId: 'ex-1',
      clientOrderId: order.clientOrderId,
      symbol: 'BTCUSDT',
      side: 'buy',
      state: 'filled',
      executedQuantity: '100',
      executedQuoteAmount: '100',
      averagePrice: '1',
      commissions: [],
    });
    return { exchange, order };
  };

  it('still asks about an order that was sent when the signal reaper fails', async () => {
    const { exchange, order } = await sentOrder();
    const failing = vi.spyOn(SignalModel, 'find').mockImplementationOnce(() => {
      throw new Error('db down');
    });

    const result = await runTick(depsFor(exchange));
    failing.mockRestore();

    expect(result.bots).toBe(1);
    expect((await OrderModel.findById(order._id))?.status).toBe('filled');
  });

  it('still asks about an order that was sent when a signal cannot be claimed', async () => {
    const { exchange, order } = await sentOrder();
    const failing = vi.spyOn(SignalModel, 'findOneAndUpdate').mockImplementationOnce(() => {
      throw new Error('db down');
    });

    const result = await runTick(depsFor(exchange));
    failing.mockRestore();

    expect(result.bots).toBe(1);
    expect((await OrderModel.findById(order._id))?.status).toBe('filled');
  });
});

describe('createEngineLoop', () => {
  it('runs ticks one after another, never two at once, and stops waiting for the tick in progress', async () => {
    let running = 0;
    let overlapped = false;
    let ticks = 0;
    const loop = createEngineLoop({
      tick: async () => {
        running += 1;
        overlapped ||= running > 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        running -= 1;
        ticks += 1;
      },
      intervalMs: 1,
      logger,
    });

    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 80));
    await loop.stop();
    const stoppedAt = ticks;
    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(overlapped).toBe(false);
    expect(ticks).toBeGreaterThan(1);
    expect(running).toBe(0);
    expect(ticks).toBe(stoppedAt);
  });

  it('keeps going after a tick that fails, and logs the error by its name only', async () => {
    let calls = 0;
    const lines: string[] = [];
    const loop = createEngineLoop({
      tick: () => {
        calls += 1;
        if (calls === 1) return Promise.reject(new Error('https://x?signature=SECRET'));
        return Promise.resolve();
      },
      intervalMs: 1,
      logger: createTestLoggerTo(lines),
    });

    loop.start();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await loop.stop();

    expect(calls).toBeGreaterThan(1);
    expect(lines.join('\n')).toContain('Error');
    expect(lines.join('\n')).not.toContain('SECRET');
  });
});

const createTestLoggerTo = (lines: string[]) =>
  createLogger(createTestEnv({ LOG_LEVEL: 'debug' }), {
    write: (line: string) => void lines.push(line),
  });
