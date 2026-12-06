import { Types } from 'mongoose';
import type { BotStatus, StrategySignalsPage } from '@app/shared';
import { NotFoundError, ValidationError } from '../../platform/http/errors.js';
import { placeOfCursor } from '../../platform/pagination/time-id-cursor.js';
import { CATALOG_STATUSES, NOT_FOUND_MESSAGE } from '../bots/bot.constants.js';
import { BotModel } from '../bots/bot.model.js';
import { readSignalsPage } from './read-strategy-signals.js';
import { summaryOfStrategy } from './signal-summary.js';
import type { StrategySignalsQuery } from './strategy-signals.schemas.js';

/** What the routes ask of the history of a strategy's signals. */
export interface StrategySignalsService {
  /** For a signed-in person: only a strategy that is in the catalog. Any other reads exactly like one that does not exist. */
  forUser(strategyId: string, query: StrategySignalsQuery): Promise<StrategySignalsPage>;
  /** For the operator: a strategy of any state. */
  forAdmin(strategyId: string, query: StrategySignalsQuery): Promise<StrategySignalsPage>;
}

/**
 * The strategy's id, once the strategy is known to exist (and, for a person, to be in the catalog). A malformed id, a missing strategy and
 * a draft, a paused or a retired one all throw the same `404` with the same words, so the answer tells nothing about a strategy the
 * catalog hides.
 */
const knownStrategy = async (id: string, catalogOnly: boolean): Promise<Types.ObjectId> => {
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
  const strategyId = new Types.ObjectId(id);
  const filter = catalogOnly
    ? { _id: strategyId, status: { $in: CATALOG_STATUSES as BotStatus[] } }
    : { _id: strategyId };
  if ((await BotModel.exists(filter)) === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
  return strategyId;
};

/** One page of the history, and the counters when it is the first page. */
const pageOf = async (
  strategyId: Types.ObjectId,
  query: StrategySignalsQuery,
): Promise<StrategySignalsPage> => {
  if (query.cursor === undefined) {
    const [page, summary] = await Promise.all([
      readSignalsPage(strategyId, null),
      summaryOfStrategy(strategyId),
    ]);
    return { ...page, summary };
  }
  const place = placeOfCursor(query.cursor);
  if (place === null) throw new ValidationError([{ path: 'cursor', message: 'Invalid cursor' }]);
  return { ...(await readSignalsPage(strategyId, place)), summary: null };
};

/** Builds the service of a strategy's history. */
export const createStrategySignalsService = (): StrategySignalsService => ({
  forUser: async (strategyId, query) => pageOf(await knownStrategy(strategyId, true), query),
  forAdmin: async (strategyId, query) => pageOf(await knownStrategy(strategyId, false), query),
});
