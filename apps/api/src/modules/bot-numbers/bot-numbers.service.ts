import { Types } from 'mongoose';
import type { BotNumbers, BotNumbersEntry, PersonNumbers } from '@app/shared';
import { NotFoundError } from '../../platform/http/errors.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { NOT_FOUND_MESSAGE } from '../connections/connection.constants.js';
import { balanceOf, type StoredBalance } from './balance-of.js';
import { readBotNumbers, type BotRef } from './read-bot-numbers.js';
import { totalsOf } from './totals.js';

/** What the numbers of bots are read through: the bot's own, and all of one person's. */
export interface BotNumbersService {
  /** The numbers of one of the person's own bots; someone else's reads exactly like one that does not exist. */
  forBot(userId: string, connectionId: string): Promise<BotNumbers>;
  /** The numbers of every bot of one person, newest bot first, with the totals of each network. */
  forPerson(userId: Types.ObjectId | string): Promise<PersonNumbers>;
}

/** The fields of a bot that say where it trades and what its balance was last read as: nothing of its key is ever selected. */
const BOT_FIELDS = 'account.network account.exchangeUid account.balance account.balanceFailedAt';

interface BotRow {
  readonly _id: Types.ObjectId;
  readonly account: StoredBalance & {
    readonly network: BotRef['network'];
    readonly exchangeUid: string;
  };
}

const refOf = (row: BotRow): BotRef => ({
  id: row._id,
  network: row.account.network,
  accountExchangeUid: row.account.exchangeUid,
  balance: balanceOf(row.account),
});

/** Builds the service that reads the numbers of bots. */
export const createBotNumbersService = (): BotNumbersService => ({
  forBot: async (userId, connectionId) => {
    // A malformed id is a missing one, and it never reaches the database as a query.
    if (!Types.ObjectId.isValid(connectionId) || !Types.ObjectId.isValid(userId)) {
      throw new NotFoundError(NOT_FOUND_MESSAGE);
    }
    const row = await ConnectionModel.findOne({ _id: connectionId, userId })
      .select(BOT_FIELDS)
      .lean<BotRow | null>();
    if (row === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
    return readBotNumbers(refOf(row));
  },

  forPerson: async (userId) => {
    const rows = await ConnectionModel.find({ userId })
      .select(BOT_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .lean<BotRow[]>();
    const bots: BotNumbersEntry[] = [];
    // One bot after the other: each one is a walk of its own orders, and the database is not asked for all of them at once.
    for (const row of rows) {
      bots.push({ connectionId: row._id.toString(), numbers: await readBotNumbers(refOf(row)) });
    }
    return { bots, totals: totalsOf(bots.map((entry) => entry.numbers)) };
  },
});
