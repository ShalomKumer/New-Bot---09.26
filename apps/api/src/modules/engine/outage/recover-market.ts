import type { Types } from 'mongoose';
import { OrderModel } from '../../../platform/db/models.js';
import {
  finishRecovery,
  markRecoveryPass,
  restartRecoveryUnwatched,
  type HealthRow,
} from '../../exchange-health/exchange-health.js';
import { ORDER_VALIDITY_MS, RECOVERY_BATCH, UNWATCHED_AFTER_MS } from '../engine.constants.js';
import { compactBot } from './compact-bot.js';
import { disposeWaiting, type DisposeContext } from './dispose-waiting.js';
import { isSet } from '../../../platform/is-set.js';

/**
 * A market whose check was answered, before anything of it goes out again: every bot's waiting actions are brought up to date by the alerts that
 * came meanwhile, and every order that was not sent is released or handed to its owner (`disposeWaiting`). In batches, so a tick stays short;
 * each order is marked with this recovery, so a recovery cut off goes on where it stopped. Only when none is left does the market answer again.
 * An order that MAY EXIST is left as it is and is asked about first, like always; it records what it waited through, which decides what happens
 * to it if the exchange proves it has none, and after a series that reached `down` the hour it may stay unconfirmed counts from now. An order
 * whose strategy still has a signal being fanned out waits for it, and the market stays `recovering` until then.
 */
export const recoverMarket = async (row: HealthRow, ctx: DisposeContext): Promise<boolean> => {
  const market = { exchange: row.exchange, network: row.network };
  // Written together with the state, so a row that is recovering has it.
  const recovery = row.recoveringSince ?? new Date(0);
  const lastPass = row.lastRecoveryPassAt ?? recovery;
  if (ctx.now().getTime() - lastPass.getTime() >= UNWATCHED_AFTER_MS) {
    await restartRecoveryUnwatched(row, ctx.now());
    return false;
  }
  await markRecoveryPass(row, ctx.now());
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
  const unwatched = row.unwatched === true;
  let deferred = 0;
  for (const order of left) {
    if ((await disposeWaiting(order, row, ctx)) === 'deferred') deferred += 1;
  }

  if (deferred > 0 || waiting.length === RECOVERY_BATCH) return false;
  const sent = {
    ...(isSet(row.downSince) ? { outageWentDown: true, unconfirmedFrom: ctx.now() } : {}),
    ...(unwatched ? { outageUnwatched: true } : {}),
  };
  await OrderModel.updateMany(
    { ...market, status: 'submitted' },
    {
      $min: { outageStartedAt: row.startedAt ?? recovery },
      ...(Object.keys(sent).length === 0 ? {} : { $set: sent }),
    },
  );
  // What this recovery released earlier could not be sent while it lasted (it may have waited for another strategy's signal): it is good
  // again for the usual validity from now. The 24 hours are still asked at the send.
  await OrderModel.updateMany(
    { ...market, status: 'pending', releasedAt: recovery },
    { $set: { notAfter: new Date(ctx.now().getTime() + ORDER_VALIDITY_MS) } },
  );
  const done = await finishRecovery(row, ctx.now());
  if (done) ctx.logger.info(market, 'An exchange answers again');
  return done;
};
