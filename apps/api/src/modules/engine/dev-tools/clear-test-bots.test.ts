import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { ConnectionModel, OrderModel, ProposalModel } from '../../../platform/db/models.js';
import {
  orderContextFixture,
  seedBot,
  seedProposal,
  seedSignal,
  seedStrategy,
  seedUser,
} from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import type { AuditEntry, AuditService } from '../../audit/audit.service.js';
import { clearTestBots, planClearTestBots } from './clear-test-bots.js';

useMemoryMongo();

const recorded: AuditEntry[] = [];
const audit: AuditService = {
  record: (entry) => void recorded.push(entry),
  recordStrict: (entry) => {
    recorded.push(entry);
    return Promise.resolve();
  },
};

/** One bot made before the mode existed, one made since, each with an order; and an order from before the worker. */
const scene = async () => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  const old = await seedBot({ userId: user._id, strategyId: strategy._id });
  await ConnectionModel.updateOne({ _id: old._id }, { $unset: { mode: 1 } });
  const current = await seedBot({
    userId: (await seedUser())._id,
    strategyId: strategy._id,
    mode: 'manual',
  });
  const orderOf = (connectionId: Types.ObjectId, userId: Types.ObjectId, tag: string) =>
    OrderModel.create({
      signalId: new Types.ObjectId(),
      connectionId,
      userId,
      ...orderContextFixture({ strategyId: strategy._id }),
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      clientOrderId: `order-${tag}`,
    });
  await orderOf(old._id, user._id, 'old');
  await orderOf(current._id, current.userId, 'current');
  // An order from before the worker: it has no strategy on it, which the model now requires, so it is written past the model.
  await OrderModel.collection.insertOne({
    signalId: new Types.ObjectId(),
    connectionId: new Types.ObjectId(),
    userId: new Types.ObjectId(),
    exchange: 'binance',
    symbol: 'BTCUSDT',
    side: 'buy',
    clientOrderId: 'order-legacy',
    status: 'filled',
  });
  const signal = await seedSignal(strategy._id);
  await seedProposal(current, signal);
  return { strategy, old, current };
};

describe('planClearTestBots', () => {
  it('counts the bots with no mode, their orders and the orders from before the worker - and deletes nothing', async () => {
    const { old, strategy } = await scene();

    const report = await planClearTestBots();

    expect(report.bots).toHaveLength(1);
    expect(report.bots[0]).toMatchObject({
      id: old._id.toString(),
      strategyKey: strategy.key,
    });
    expect(report.ordersOfThem).toBe(1);
    expect(report.legacyOrders).toBe(1);
    expect(report.proposalsOfThem).toBe(0);
    expect(await ConnectionModel.countDocuments()).toBe(2);
    expect(await OrderModel.countDocuments()).toBe(3);
  });

  it('says nothing that could be a key or an address', async () => {
    await scene();

    const text = JSON.stringify(await planClearTestBots());

    expect(text).not.toMatch(/apiKey|apiSecret|ciphertext|@example\.com|exchangeUid/);
  });

  it('never lists a bot of the REAL market, even one with no mode: it is not a test bot, whatever else is true of it', async () => {
    const strategy = await seedStrategy();
    const real = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      account: { network: 'mainnet' },
    });
    await ConnectionModel.updateOne({ _id: real._id }, { $unset: { mode: 1 } });

    expect((await planClearTestBots()).bots).toEqual([]);
    await clearTestBots({ audit });
    expect(await ConnectionModel.countDocuments({ _id: real._id })).toBe(1);
  });

  it('finds nothing when every bot has a mode', async () => {
    const strategy = await seedStrategy();
    await seedBot({ userId: (await seedUser())._id, strategyId: strategy._id, mode: 'auto' });

    const report = await planClearTestBots();

    expect(report.bots).toEqual([]);
    expect(report.legacyOrders).toBe(0);
  });
});

describe('clearTestBots', () => {
  it('deletes the bots with no mode and their orders, and the orders from before the worker - and keeps everything else', async () => {
    const { old, current } = await scene();
    recorded.length = 0;

    const report = await clearTestBots({ audit });

    expect(report.bots).toHaveLength(1);
    expect(await ConnectionModel.findById(old._id)).toBeNull();
    expect(await ConnectionModel.findById(current._id)).not.toBeNull();
    const orders = await OrderModel.find({}).lean();
    expect(orders.map((order) => order.clientOrderId)).toEqual(['order-current']);
    expect(await ProposalModel.countDocuments()).toBe(1);
  });

  it('writes each deletion to the security log BEFORE it happens, and says it came from the script', async () => {
    const { old } = await scene();
    recorded.length = 0;
    let stillThereWhenRecorded: boolean | undefined;
    const checking: AuditService = {
      record: audit.record,
      recordStrict: async (entry) => {
        stillThereWhenRecorded = (await ConnectionModel.exists({ _id: old._id })) !== null;
        recorded.push(entry);
      },
    };

    await clearTestBots({ audit: checking });

    expect(stillThereWhenRecorded).toBe(true);
    expect(recorded).toEqual([
      {
        action: 'connection.delete',
        targetType: 'connection',
        targetId: old._id.toString(),
        metadata: { via: 'development_script', reason: 'no_mode' },
      },
    ]);
  });

  it('deletes nothing of a bot whose deletion cannot be recorded', async () => {
    const { old } = await scene();
    const failing: AuditService = {
      record: audit.record,
      recordStrict: () => Promise.reject(new Error('the log is down')),
    };

    await expect(clearTestBots({ audit: failing })).rejects.toThrow('the log is down');

    expect(await ConnectionModel.findById(old._id)).not.toBeNull();
  });

  it('touches nothing of a bot that was given a mode between the plan and its deletion', async () => {
    const { old } = await scene();
    const original = ConnectionModel.deleteOne.bind(ConnectionModel);
    vi.spyOn(ConnectionModel, 'deleteOne').mockImplementationOnce(((...args: unknown[]) =>
      ConnectionModel.updateOne({ _id: old._id }, { mode: 'manual' }).then(() =>
        (original as (...a: unknown[]) => unknown)(...args),
      )) as never);

    await clearTestBots({ audit });
    vi.restoreAllMocks();

    expect(await ConnectionModel.findById(old._id)).not.toBeNull();
    expect(await OrderModel.countDocuments({ connectionId: old._id })).toBe(1);
  });

  it('never deletes a bot that has a mode, even if it is asked for twice', async () => {
    const { current } = await scene();

    await clearTestBots({ audit });
    const second = await clearTestBots({ audit });

    expect(second.bots).toEqual([]);
    expect(await ConnectionModel.findById(current._id)).not.toBeNull();
  });
});
