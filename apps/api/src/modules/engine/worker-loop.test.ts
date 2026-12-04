import { describe, expect, it, vi } from 'vitest';
import { createExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import { OrderModel, ProposalModel, SignalModel } from '../../platform/db/models.js';
import { createLogger } from '../../platform/logger.js';
import {
  seedBot,
  seedProposal,
  seedSignal,
  seedStrategy,
  seedUser,
  testEncryptionKey,
} from '../../test/engine-fixtures.js';
import { NO_KEY_NOTICE, NO_REAL_MONEY } from '../../test/engine-scene.js';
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
  realMoney: NO_REAL_MONEY,
  notifyKeyRejected: NO_KEY_NOTICE,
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

describe('runTick with a manual bot', () => {
  const manualBot = async (strategy: Awaited<ReturnType<typeof seedStrategy>>) =>
    seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'manual',
      createdAt: new Date(Date.now() - 3_600_000),
    });

  it('turns a signal into a proposal that waits and sends nothing', async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    const bot = await manualBot(strategy);
    const signal = await seedSignal(strategy._id, { receivedAt: new Date(Date.now() - 30_000) });

    const result = await runTick(depsFor(exchange));

    expect(result).toEqual({ signals: 1, bots: 0 });
    expect(
      await ProposalModel.findOne({ signalId: signal._id, connectionId: bot._id }),
    ).toMatchObject({
      state: 'waiting',
    });
    expect(await OrderModel.countDocuments()).toBe(0);
    expect(exchange.placements).toHaveLength(0);
  });

  it('trades an approval in the very tick that finds it, on the same path as an automatic order', async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    const bot = await manualBot(strategy);
    const signal = await seedSignal(strategy._id, {
      receivedAt: new Date(Date.now() - 40 * 60_000),
      status: 'completed',
    });
    // Approved a moment ago, 40 minutes after the alert; the request that approved it died before it wrote the order.
    const proposal = await seedProposal(bot, signal, {
      state: 'approved',
      decidedAt: new Date(Date.now() - 1_000),
    });

    const result = await runTick(depsFor(exchange));

    expect(result.bots).toBe(1);
    const order = await OrderModel.findOne({ signalId: signal._id });
    expect(order?.status).toBe('filled');
    expect(order?.approvedAt).toEqual(proposal.decidedAt);
    expect(exchange.placements).toHaveLength(1);
    expect((await ProposalModel.findById(proposal._id))?.orderWrittenAt).toBeDefined();
  });

  it('leaves a proposal that is two days old waiting - it never expires by time (ADR-11) - and sends nothing', async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    const bot = await manualBot(strategy);
    const signal = await seedSignal(strategy._id, {
      receivedAt: new Date(Date.now() - 48 * 3_600_000),
      status: 'completed',
    });
    const proposal = await seedProposal(bot, signal);

    await runTick(depsFor(exchange));
    await runTick(depsFor(exchange));

    expect((await ProposalModel.findById(proposal._id))?.state).toBe('waiting');
    expect(exchange.placements).toHaveLength(0);
  });

  it('cancels a proposal whose bot was paused, and an approval of it would be refused meanwhile', async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    const bot = await manualBot(strategy);
    const signal = await seedSignal(strategy._id, {
      receivedAt: new Date(Date.now() - 60_000),
      status: 'completed',
    });
    const proposal = await seedProposal(bot, signal);
    await bot.updateOne({ status: 'paused' });

    await runTick(depsFor(exchange));

    expect((await ProposalModel.findById(proposal._id))?.state).toBe('cancelled');
  });

  it('goes on to the orders when the stages of the proposals fail', async () => {
    const exchange = createFakeExchange();
    const strategy = await seedStrategy();
    await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      createdAt: new Date(Date.now() - 3_600_000),
    });
    await seedSignal(strategy._id, { receivedAt: new Date(Date.now() - 30_000) });
    vi.spyOn(ProposalModel, 'find').mockImplementation(() => {
      throw new Error('the database went away');
    });
    vi.spyOn(ProposalModel, 'updateMany').mockRejectedValue(new Error('the database went away'));

    const result = await runTick(depsFor(exchange));
    vi.restoreAllMocks();

    expect(result).toEqual({ signals: 1, bots: 1 });
    expect(exchange.placements).toHaveLength(1);
  });

  it('does not let one strategy that waits for an earlier signal delay the signals of another', async () => {
    const exchange = createFakeExchange();
    const stuck = await seedStrategy();
    await manualBot(stuck);
    const free = await seedStrategy();
    await seedBot({
      userId: (await seedUser())._id,
      strategyId: free._id,
      createdAt: new Date(Date.now() - 3_600_000),
    });
    // The earlier signal of the first strategy is held by another worker that is alive.
    await seedSignal(stuck._id, {
      receivedAt: new Date(Date.now() - 50_000),
      status: 'processing',
      attempts: 1,
      lockedAt: new Date(),
      lockedBy: 'worker-b',
    });
    const waiting = await seedSignal(stuck._id, { receivedAt: new Date(Date.now() - 40_000) });
    const independent = await seedSignal(free._id, { receivedAt: new Date(Date.now() - 30_000) });

    const result = await runTick(depsFor(exchange));

    // Only the independent one is done: a signal that was put back to wait is not counted.
    expect(result.signals).toBe(1);
    expect((await SignalModel.findById(waiting._id))?.status).toBe('pending');
    expect((await SignalModel.findById(independent._id))?.status).toBe('completed');
    expect(exchange.placements).toHaveLength(1);
  });
});
