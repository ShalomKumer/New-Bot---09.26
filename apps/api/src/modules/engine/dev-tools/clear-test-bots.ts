import { Types } from 'mongoose';
import {
  BotModel,
  ConnectionModel,
  OrderModel,
  ProposalModel,
} from '../../../platform/db/models.js';
import type { AuditService } from '../../audit/audit.service.js';

/** What the helper would delete, or did: counts and ids, never an address or a key. */
export interface ClearReport {
  /** The bots with no mode: made before the choice existed (docs/engine.md, decision 5). */
  readonly bots: ReadonlyArray<{
    readonly id: string;
    readonly userId: string;
    readonly strategyKey: string | null;
    readonly createdAt: Date | null;
  }>;
  /** The orders of those bots. */
  readonly ordersOfThem: number;
  /** Orders from before the worker, which lack the fields every order has now: they cannot be read any more. */
  readonly legacyOrders: number;
  /** The proposals of those bots (none are expected). */
  readonly proposalsOfThem: number;
}

/**
 * Finds what the clean-up of the test bots would delete, and deletes nothing. A bot is a test bot when it has NO mode: the choice was made
 * for every bot made since the mode existed, so these are the ones from before (`docs/engine.md`, decision 5: "no migration - today's test
 * bots are deleted"). Only ids and counts are read: the account of a bot (its keys) is never selected.
 */
export const planClearTestBots = async (): Promise<ClearReport> => {
  // Bots of the testnet only, named in the filter: a bot of the real market is never a test bot, whatever else is true of it.
  const bots = await ConnectionModel.find({
    mode: { $exists: false },
    'account.network': 'testnet',
  })
    .select('_id userId botId createdAt')
    .lean();
  const ids = bots.map((bot) => bot._id);
  const strategies = new Map(
    (
      await BotModel.find({ _id: { $in: bots.map((bot) => bot.botId) } })
        .select('key')
        .lean()
    ).map((strategy) => [strategy._id.toString(), strategy.key]),
  );
  return {
    bots: bots.map((bot) => ({
      id: bot._id.toString(),
      userId: bot.userId.toString(),
      strategyKey: strategies.get(bot.botId.toString()) ?? null,
      createdAt: bot.createdAt ?? null,
    })),
    ordersOfThem: await OrderModel.countDocuments({ connectionId: { $in: ids } }),
    legacyOrders: await OrderModel.countDocuments({ strategyId: { $exists: false } }),
    proposalsOfThem: await ProposalModel.countDocuments({ connectionId: { $in: ids } }),
  };
};

/**
 * Deletes what `planClearTestBots` found, with the user's yes given by running it with `--confirm`: the bots (and their keys, which live
 * inside them), their orders and proposals, and the orders from before the worker. Each bot's deletion is written to the security log
 * BEFORE it happens (a change the system makes to a bot is on the record) and awaited. Safe to run twice.
 */
export const clearTestBots = async ({ audit }: { audit: AuditService }): Promise<ClearReport> => {
  const report = await planClearTestBots();
  for (const bot of report.bots) {
    await audit.recordStrict({
      action: 'connection.delete',
      targetType: 'connection',
      targetId: bot.id,
      metadata: { via: 'development_script', reason: 'no_mode' },
    });
    const id = new Types.ObjectId(bot.id);
    const deleted = await ConnectionModel.deleteOne({
      _id: id,
      mode: { $exists: false },
      'account.network': 'testnet',
    });
    // A bot that was given a mode between the plan and now is not a test bot any more: nothing of it is touched.
    if (deleted.deletedCount !== 1) continue;
    await OrderModel.deleteMany({ connectionId: id });
    await ProposalModel.deleteMany({ connectionId: id });
  }
  await OrderModel.deleteMany({ strategyId: { $exists: false } });
  return report;
};
