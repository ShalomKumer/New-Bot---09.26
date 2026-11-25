import type { Types } from 'mongoose';
import { OrderModel } from '../../../platform/db/models.js';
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
 * After a signal wrote its order or its proposal for each bot: where an older action of a bot waits - for its owner, or because its market does
 * not answer - the new alert settles it now (`compactBot`). It runs before the signal is completed, so a run cut off is made again. Every bot is
 * tried; the first failure is thrown after them, which leaves the signal for the reaper.
 */
export const settleAfterFanOut = async ({
  bots,
  now,
  logger,
}: {
  bots: readonly FannedBot[];
  now: () => Date;
  logger?: Logger | undefined;
}): Promise<void> => {
  if (bots.length === 0) return;
  const health = await readHealth();
  const holding = new Set(
    (
      await OrderModel.distinct('connectionId', {
        connectionId: { $in: bots.map((bot) => bot.connectionId) },
        status: 'held',
      })
    ).map((id) => String(id)),
  );

  const failures: unknown[] = [];
  for (const bot of bots) {
    const marketAnswers = isAnswering(health.get(marketKey(bot)));
    if (marketAnswers && !holding.has(bot.connectionId.toString())) continue;
    try {
      await compactBot({ connectionId: bot.connectionId, marketAnswers, now: now(), logger });
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw failures[0];
};
