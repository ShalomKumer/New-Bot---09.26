import type { Types } from 'mongoose';
import { OrderModel } from '../../../platform/db/models.js';
import { finishRecovery, type HealthRow } from '../../exchange-health/exchange-health.js';
import { RECOVERY_BATCH } from '../engine.constants.js';
import { compactBot } from './compact-bot.js';
import { disposeWaiting, type DisposeContext } from './dispose-waiting.js';
import { isSet } from '../../../platform/is-set.js';

/**
 * A market whose check was answered, before anything of it goes out again: every bot's waiting actions are brought up to date by the alerts that
 * came meanwhile, and every order that was not sent is released or handed to its owner (`disposeWaiting`). In batches, so a tick stays short;
 * each order is marked with this recovery, so a recovery cut off goes on where it stopped. Only when none is left does the market answer again.
 * An order that MAY EXIST is left as it is and is asked about first, like always; after a series that reached `down`, the hour it may stay
 * unconfirmed counts from now.
 */
export const recoverMarket = async (row: HealthRow, ctx: DisposeContext): Promise<boolean> => {
  const market = { exchange: row.exchange, network: row.network };
  // Written together with the state, so a row that is recovering has it.
  const recovery = row.recoveringSince ?? new Date(0);
  const waiting = await OrderModel.find({
    ...market,
    status: 'pending',
    releasedAt: { $ne: recovery },
  })
    .sort({ signalReceivedAt: 1, signalId: 1 })
    .limit(RECOVERY_BATCH)
    .select('connectionId')
    .lean();

  const bots = new Map<string, Types.ObjectId>();
  for (const order of waiting) bots.set(order.connectionId.toString(), order.connectionId);
  for (const connectionId of bots.values()) {
    await compactBot({ connectionId, marketAnswers: false, now: ctx.now(), logger: ctx.logger });
  }

  // Read again: the compaction closed some, and the rest are dealt with in the state they are in now.
  const left = await OrderModel.find({
    _id: { $in: waiting.map((order) => order._id) },
    status: 'pending',
  }).lean();
  for (const order of left) await disposeWaiting(order, row, ctx);

  if (waiting.length === RECOVERY_BATCH) return false;
  if (isSet(row.downSince)) {
    await OrderModel.updateMany(
      { ...market, status: 'submitted', unconfirmedFrom: { $exists: false } },
      { $set: { unconfirmedFrom: ctx.now() } },
    );
  }
  const done = await finishRecovery(row, ctx.now());
  if (done) ctx.logger.info(market, 'An exchange answers again');
  return done;
};
