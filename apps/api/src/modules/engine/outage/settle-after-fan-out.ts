import type { Types } from 'mongoose';
import { OrderModel, ProposalModel } from '../../../platform/db/models.js';
import type { Logger } from '../../../platform/logger.js';
import {
  isAnswering,
  marketKey,
  readHealth,
  type Market,
} from '../../exchange-health/exchange-health.js';
import { compactBot } from './compact-bot.js';

/** A bot a signal was fanned out to, with its market. */
export interface FannedBot extends Market {
  readonly connectionId: Types.ObjectId;
}

/**
 * The bots, among these, that have something of an older alert to settle with this one: an order that waits for its owner, or a pair this very
 * fan-out left half closed (the older half names this signal). A fixed number of reads however many bots a strategy has, because this runs for
 * every alert before any order of it may go out.
 */
const botsWithSomethingToSettle = async (
  connectionIds: readonly Types.ObjectId[],
  signalId: Types.ObjectId,
): Promise<ReadonlySet<string>> => {
  const mine = { connectionId: { $in: connectionIds } };
  const found = await Promise.all([
    OrderModel.distinct('connectionId', { ...mine, status: 'held' }),
    OrderModel.distinct('connectionId', {
      ...mine,
      closedBy: signalId,
      skipReason: 'cancelled_out',
    }),
    ProposalModel.distinct('connectionId', { ...mine, closedBy: signalId, state: 'cancelled_out' }),
  ]);
  return new Set(found.flat().map((id) => String(id)));
};

/**
 * After a signal wrote its order or its proposal for each bot: where an older action of a bot waits - for its owner, or because its market does
 * not answer - the new alert settles it now (`compactBot`). It runs before the signal is completed, so a run cut off is made again. Every bot is
 * tried; the first failure is thrown after them, which leaves the signal for the reaper.
 */
export const settleAfterFanOut = async ({
  bots,
  now,
  logger,
  signalId,
}: {
  bots: readonly FannedBot[];
  now: () => Date;
  logger?: Logger | undefined;
  /** The signal being fanned out: what it wrote is written, though it is not completed yet. */
  signalId: Types.ObjectId;
}): Promise<void> => {
  if (bots.length === 0) return;
  const health = await readHealth();
  const toSettle = await botsWithSomethingToSettle(
    bots.map((bot) => bot.connectionId),
    signalId,
  );

  const failures: unknown[] = [];
  for (const bot of bots) {
    const marketAnswers = isAnswering(health.get(marketKey(bot)));
    if (marketAnswers && !toSettle.has(bot.connectionId.toString())) continue;
    try {
      await compactBot({
        connectionId: bot.connectionId,
        marketAnswers,
        now: now(),
        logger,
        fanningOut: signalId,
      });
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw failures[0];
};
