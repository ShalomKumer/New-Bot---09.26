import { describe, expect, it, vi } from 'vitest';
import { OrderModel, ProposalModel, SignalModel } from '../../../platform/db/models.js';
import { seedBot, seedSignal, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { SIGNAL_REQUEUE_DELAY_MS } from '../engine.constants.js';
import { fanOutSignal } from './fan-out-signal.js';
import { requeueSignal } from './requeue-signal.js';

useMemoryMongo();

const NOW = new Date('2026-06-01T12:00:00Z');
const before = new Date('2026-06-01T10:00:00Z');
const WORKER = 'worker-a';

/** A strategy with one automatic bot, one manual bot and one with no mode, all made before the signals. */
const scene = async () => {
  const strategy = await seedStrategy();
  const bots = {
    auto: await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'auto',
      createdAt: before,
    }),
    manual: await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'manual',
      createdAt: before,
    }),
    unset: await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      createdAt: before,
    }),
  };
  await bots.unset.updateOne({ $unset: { mode: 1 } });
  return { strategy, bots };
};

/** A signal this worker holds, as the claim leaves it. */
const heldSignal = (
  strategyId: Parameters<typeof seedSignal>[0],
  minutes: number,
  overrides: Record<string, unknown> = {},
) =>
  seedSignal(strategyId, {
    receivedAt: new Date(NOW.getTime() - 60 * 60_000 + minutes * 60_000),
    status: 'processing',
    attempts: 1,
    lockedAt: NOW,
    lockedBy: WORKER,
    ...overrides,
  });

describe('fanOutSignal - an order for an automatic bot, a proposal for a manual one', () => {
  it('writes each its own, and none for a bot that has no mode', async () => {
    const { strategy, bots } = await scene();
    const signal = await heldSignal(strategy._id, 0, { action: 'buy' });

    const result = await fanOutSignal({ signal, now: () => NOW });

    expect(result).toEqual({ ordersCreated: 1, proposalsWaiting: 1, deferred: false });
    const orders = await OrderModel.find({}).lean();
    expect(orders.map((order) => order.connectionId)).toEqual([bots.auto._id]);
    const proposals = await ProposalModel.find({}).lean();
    expect(proposals.map((proposal) => proposal.connectionId)).toEqual([bots.manual._id]);
    expect(proposals[0]).toMatchObject({ state: 'waiting', side: 'buy', signalId: signal._id });
    expect((await SignalModel.findById(signal._id))?.status).toBe('completed');
  });

  it('writes nothing twice when it runs again', async () => {
    const { strategy } = await scene();
    const signal = await heldSignal(strategy._id, 0);

    await fanOutSignal({ signal, now: () => NOW });
    const again = await fanOutSignal({ signal, now: () => NOW });

    expect(again).toMatchObject({ ordersCreated: 0, proposalsWaiting: 0 });
    expect(await OrderModel.countDocuments()).toBe(1);
    expect(await ProposalModel.countDocuments()).toBe(1);
  });

  it('makes a manual bot’s later signal replace or cancel its earlier proposal, in the order the signals came', async () => {
    const { strategy, bots } = await scene();
    const buy = await heldSignal(strategy._id, 0, { action: 'buy' });
    await fanOutSignal({ signal: buy, now: () => NOW });
    const sell = await heldSignal(strategy._id, 5, { action: 'sell' });

    await fanOutSignal({ signal: sell, now: () => NOW });

    const states = await ProposalModel.find({ connectionId: bots.manual._id })
      .sort({ signalReceivedAt: 1 })
      .lean();
    expect(states.map((p) => p.state)).toEqual(['cancelled_out', 'cancelled_out']);
  });
});

describe('fanOutSignal - a proposal comes after the earlier signals of its strategy', () => {
  it('puts the signal back while an earlier one is still open, gives its attempt back, and writes no proposal', async () => {
    const { strategy } = await scene();
    await heldSignal(strategy._id, 0, { lockedBy: 'worker-b' });
    const later = await heldSignal(strategy._id, 5);

    const result = await fanOutSignal({ signal: later, now: () => NOW });

    expect(result.deferred).toBe(true);
    expect(await ProposalModel.countDocuments()).toBe(0);
    const row = await SignalModel.findById(later._id).lean();
    expect(row?.status).toBe('pending');
    expect(row?.attempts).toBe(0);
    expect(row?.lockedBy).toBeUndefined();
    expect(row?.nextClaimAt).toEqual(new Date(NOW.getTime() + SIGNAL_REQUEUE_DELAY_MS));
  });

  it('still writes the automatic bots’ orders when it puts the signal back, and not twice when it runs again', async () => {
    const { strategy } = await scene();
    const earlier = await heldSignal(strategy._id, 0, { lockedBy: 'worker-b' });
    const later = await heldSignal(strategy._id, 5);

    const first = await fanOutSignal({ signal: later, now: () => NOW });
    expect(first).toMatchObject({ ordersCreated: 1, deferred: true });

    await SignalModel.updateOne({ _id: earlier._id }, { status: 'completed' });
    await SignalModel.updateOne({ _id: later._id }, { status: 'processing', lockedBy: WORKER });
    const second = await fanOutSignal({
      signal: (await SignalModel.findById(later._id))!,
      now: () => NOW,
    });

    expect(second).toMatchObject({ ordersCreated: 0, proposalsWaiting: 1, deferred: false });
    expect(await OrderModel.countDocuments({ signalId: later._id })).toBe(1);
    expect(await ProposalModel.countDocuments({ signalId: later._id })).toBe(1);
  });

  it('is not held back by a signal of another strategy, or by one that has failed', async () => {
    const { strategy } = await scene();
    const other = await seedStrategy();
    await heldSignal(other._id, 0);
    await heldSignal(strategy._id, 1, { status: 'failed', attempts: 5 });
    const later = await heldSignal(strategy._id, 5);

    const result = await fanOutSignal({ signal: later, now: () => NOW });

    expect(result.deferred).toBe(false);
    expect(await ProposalModel.countDocuments({ signalId: later._id })).toBe(1);
  });

  it('does not put back a signal that has no manual bot to make a proposal for', async () => {
    const strategy = await seedStrategy();
    await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'auto',
      createdAt: before,
    });
    await heldSignal(strategy._id, 0, { lockedBy: 'worker-b' });
    const later = await heldSignal(strategy._id, 5);

    const result = await fanOutSignal({ signal: later, now: () => NOW });

    expect(result).toMatchObject({ ordersCreated: 1, deferred: false });
    expect((await SignalModel.findById(later._id))?.status).toBe('completed');
  });
});

describe('fanOutSignal - when a proposal cannot be settled', () => {
  it('tries every bot, and leaves the signal for the reaper', async () => {
    const strategy = await seedStrategy();
    const first = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'manual',
      createdAt: before,
    });
    const second = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'manual',
      createdAt: before,
    });
    const signal = await heldSignal(strategy._id, 0);
    vi.spyOn(ProposalModel, 'create').mockRejectedValueOnce(new Error('the database went away'));

    await expect(fanOutSignal({ signal, now: () => NOW })).rejects.toThrow('database went away');
    vi.restoreAllMocks();

    const made = await ProposalModel.find({}).lean();
    expect(made).toHaveLength(1);
    expect([first._id, second._id]).toContainEqual(made[0]?.connectionId);
    expect((await SignalModel.findById(signal._id))?.status).toBe('processing');

    // The reaper gives it back and the fan-out runs again: the other bot gets its proposal, the first one's is not made twice.
    await fanOutSignal({ signal, now: () => NOW });
    expect(await ProposalModel.countDocuments()).toBe(2);
    expect((await SignalModel.findById(signal._id))?.status).toBe('completed');
  });
});

describe('requeueSignal', () => {
  it('puts back only a signal the caller still holds', async () => {
    const strategy = await seedStrategy();
    const signal = await heldSignal(strategy._id, 0, { lockedBy: 'worker-b' });

    const stolen = await requeueSignal({ signalId: signal._id, workerId: WORKER, now: () => NOW });

    expect(stolen).toBe(false);
    expect((await SignalModel.findById(signal._id))?.status).toBe('processing');
  });

  it('puts back only a signal that is being processed', async () => {
    const strategy = await seedStrategy();
    const done = await heldSignal(strategy._id, 0, { status: 'completed' });

    const result = await requeueSignal({ signalId: done._id, workerId: WORKER, now: () => NOW });

    expect(result).toBe(false);
    expect((await SignalModel.findById(done._id))?.status).toBe('completed');
  });
});
