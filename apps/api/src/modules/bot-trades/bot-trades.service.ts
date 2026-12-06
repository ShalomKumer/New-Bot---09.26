import { Types } from 'mongoose';
import type { BotTradesPage } from '@app/shared';
import { NotFoundError, ValidationError } from '../../platform/http/errors.js';
import { placeOfCursor } from '../../platform/pagination/time-id-cursor.js';
import { NOT_FOUND_MESSAGE } from '../connections/connection.constants.js';
import { ConnectionModel } from '../connections/connection.model.js';
import type { BotTradesQuery } from './bot-trades.schemas.js';
import { readTradesPage } from './read-bot-trades.js';

/** What the route asks of the list of a bot's trades. */
export interface BotTradesService {
  /** One page of the trades of one of the person's own bots; someone else's bot reads exactly like one that does not exist. */
  forBot(userId: string, connectionId: string, query: BotTradesQuery): Promise<BotTradesPage>;
}

/** Builds the service of the list of a bot's trades. */
export const createBotTradesService = (): BotTradesService => ({
  forBot: async (userId, connectionId, query) => {
    // A malformed id is a missing one, and it never reaches the database as a query.
    if (!Types.ObjectId.isValid(connectionId) || !Types.ObjectId.isValid(userId)) {
      throw new NotFoundError(NOT_FOUND_MESSAGE);
    }
    const ownerId = new Types.ObjectId(userId);
    // Only the sub-account the bot is on now: nothing of its key is ever selected.
    const bot = await ConnectionModel.findOne({ _id: connectionId, userId: ownerId })
      .select('account.exchangeUid')
      .lean<{
        readonly _id: Types.ObjectId;
        readonly account: { readonly exchangeUid: string };
      } | null>();
    if (bot === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

    const place = query.cursor === undefined ? null : placeOfCursor(query.cursor);
    if (query.cursor !== undefined && place === null) {
      throw new ValidationError([{ path: 'cursor', message: 'Invalid cursor' }]);
    }
    return readTradesPage({ id: bot._id, ownerId, accountUid: bot.account.exchangeUid }, place);
  },
});
