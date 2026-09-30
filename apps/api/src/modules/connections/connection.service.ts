import { Types, type HydratedDocument } from 'mongoose';
import {
  canTransitionConnectionStatus,
  type BotStatus,
  type ConnectionStatus,
  type ExchangeId,
} from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import { AppError, ConflictError, NotFoundError } from '../../platform/http/errors.js';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import { findOneOrThrow } from '../../platform/db/find-or-throw.js';
import { createAuditService } from '../audit/audit.service.js';
import { BotModel, type Bot } from '../bots/bot.model.js';
import { ExchangeAccountModel } from '../exchange-accounts/exchange-account.model.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ConnectionModel, type Connection } from './connection.model.js';
import type { ChangeConnectionStatusInput, CreateConnectionInput } from './connection.schemas.js';

const NOT_FOUND_MESSAGE = 'Connection not found';

export class BotNotActiveError extends AppError {
  constructor() {
    super('This bot is not active right now', 409, 'BOT_NOT_ACTIVE');
  }
}

export class ExchangeAccountNotUsableError extends AppError {
  constructor() {
    super('This exchange account is not usable right now', 422, 'EXCHANGE_ACCOUNT_NOT_USABLE');
  }
}

export class ExchangeNotSupportedByBotError extends AppError {
  constructor() {
    super('This bot does not support that exchange', 422, 'EXCHANGE_NOT_SUPPORTED_BY_BOT');
  }
}

/**
 * What a user may know about the bot behind their own connection. It exists so
 * "my bots" can name the strategy - and say it was switched off - even after the
 * strategy left the catalog. A closed list of fields: never the key, the
 * webhook secret, or who created it.
 */
export interface ConnectionBotSummary {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly status: BotStatus;
}

/** A connection as the API returns it: the stored link plus its bot's summary. */
export type ConnectionView = ReturnType<HydratedDocument<Connection>['toJSON']> & {
  readonly bot: ConnectionBotSummary | null;
};

const BOT_SUMMARY_FIELDS = 'name symbol timeframe status';

const toBotSummary = (
  bot: Pick<HydratedDocument<Bot>, '_id' | 'name' | 'symbol' | 'timeframe' | 'status'>,
): ConnectionBotSummary => ({
  id: bot._id.toString(),
  name: bot.name,
  symbol: bot.symbol,
  timeframe: bot.timeframe,
  status: bot.status as BotStatus,
});

const toView = (
  connection: HydratedDocument<Connection>,
  bots: ReadonlyMap<string, ConnectionBotSummary>,
): ConnectionView => ({
  ...connection.toJSON(),
  bot: bots.get(connection.botId.toString()) ?? null,
});

/** One query for the bots behind any number of connections. */
const loadBotSummaries = async (
  connections: readonly HydratedDocument<Connection>[],
): Promise<ReadonlyMap<string, ConnectionBotSummary>> => {
  const ids = [...new Set(connections.map((connection) => connection.botId.toString()))];
  const bots = await BotModel.find({ _id: { $in: ids } }).select(BOT_SUMMARY_FIELDS);
  return new Map(bots.map((bot) => [bot._id.toString(), toBotSummary(bot)]));
};

const viewOf = async (connection: HydratedDocument<Connection>): Promise<ConnectionView> =>
  toView(connection, await loadBotSummaries([connection]));

export interface ConnectionService {
  create(input: CreateConnectionInput, userId: string, meta: RequestMeta): Promise<ConnectionView>;
  list(userId: string): Promise<ConnectionView[]>;
  get(id: string, userId: string): Promise<ConnectionView>;
  changeStatus(
    id: string,
    input: ChangeConnectionStatusInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<ConnectionView>;
  remove(id: string, userId: string, meta: RequestMeta): Promise<void>;
}

export const createConnectionService = ({ logger }: { logger: Logger }): ConnectionService => {
  const audit = createAuditService(logger);

  return {
    async create(input, userId, meta) {
      // Independent of each other - both only need the request input - so
      // fetch concurrently. Errors are still reported bot-first, exactly as
      // if this had been sequential.
      const [bot, account] = await Promise.all([
        BotModel.findById(input.botId),
        ExchangeAccountModel.findOne({ _id: input.exchangeAccountId, userId }),
      ]);

      if (bot === null) throw new NotFoundError('Bot not found');
      if (bot.status !== 'active') throw new BotNotActiveError();
      if (account === null) throw new NotFoundError('Exchange account not found');
      if (!account.isUsable) throw new ExchangeAccountNotUsableError();
      if (!bot.supportedExchanges.includes(account.exchange as ExchangeId)) {
        throw new ExchangeNotSupportedByBotError();
      }

      const [connectedToBot, accountConnected] = await Promise.all([
        ConnectionModel.exists({ userId, botId: bot._id }),
        ConnectionModel.exists({ exchangeAccountId: account._id }),
      ]);
      if (connectedToBot !== null) {
        throw new ConflictError('Already connected to this bot', 'ALREADY_CONNECTED_TO_BOT');
      }
      if (accountConnected !== null) {
        throw new ConflictError(
          'This exchange account is already connected to a bot',
          'EXCHANGE_ACCOUNT_ALREADY_CONNECTED',
        );
      }

      try {
        const connection = await ConnectionModel.create({
          userId: new Types.ObjectId(userId),
          botId: bot._id,
          exchangeAccountId: account._id,
        });

        audit.record({
          action: 'connection.create',
          actorUserId: userId,
          targetType: 'connection',
          targetId: connection._id.toString(),
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { botId: bot._id.toString(), exchangeAccountId: account._id.toString() },
        });

        return toView(connection, new Map([[bot._id.toString(), toBotSummary(bot)]]));
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          throw new ConflictError('This connection already exists', 'CONNECTION_CONFLICT');
        }
        throw error;
      }
    },

    async list(userId) {
      const connections = await ConnectionModel.find({ userId }).sort({ createdAt: -1 });
      const bots = await loadBotSummaries(connections);
      return connections.map((connection) => toView(connection, bots));
    },

    async get(id, userId) {
      const connection = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
      return viewOf(connection);
    },

    async changeStatus(id, input, userId, meta) {
      const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
      const from = current.status as ConnectionStatus;
      if (!canTransitionConnectionStatus(from, input.status)) {
        throw new ConflictError(
          `A connection cannot move from "${from}" to "${input.status}"`,
          'INVALID_STATUS_TRANSITION',
        );
      }

      // Turning a bot ON is held to the same rules as connecting one: its strategy must be
      // active (an admin may have switched it off - only the owner turns a bot back on, and
      // only once the strategy is back) and its account must be usable. Turning one OFF is
      // always allowed.
      if (input.status === 'active') {
        const [bot, account] = await Promise.all([
          BotModel.findById(current.botId).select('status'),
          ExchangeAccountModel.findById(current.exchangeAccountId).select('isUsable'),
        ]);
        if (bot === null || bot.status !== 'active') throw new BotNotActiveError();
        if (account === null || !account.isUsable) throw new ExchangeAccountNotUsableError();
      }

      // Condition the write on the status just validated, so a concurrent
      // change (e.g. the system disabling it) can't be silently overwritten.
      // The owner acting clears any "the system paused this" reason.
      const connection = await ConnectionModel.findOneAndUpdate(
        { _id: id, userId, status: from },
        { $set: { status: input.status }, $unset: { pauseReason: 1 } },
        { returnDocument: 'after' },
      );
      if (connection === null) {
        throw new ConflictError(
          "This connection's status just changed - check it and try again",
          'STATUS_CHANGED_CONCURRENTLY',
        );
      }

      // Write-then-verify. The check above and this write are not one atomic step, so an admin
      // switching the strategy off in between would have its pause pass miss this (then still
      // paused) connection and leave a bot ON under an off strategy. Re-reading after the write
      // closes both orders: if the strategy is still active the admin's pass has not run yet and
      // will catch this connection; if it is not, put the bot straight back.
      if (input.status === 'active') {
        const strategyStillActive = await BotModel.exists({ _id: current.botId, status: 'active' });
        if (strategyStillActive === null) {
          await ConnectionModel.updateOne(
            { _id: id, userId, status: 'active' },
            { $set: { status: 'paused', pauseReason: 'strategy_deactivated' } },
          );
          throw new BotNotActiveError();
        }
      }

      audit.record({
        action: 'connection.status_change',
        actorUserId: userId,
        targetType: 'connection',
        targetId: connection._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { from, to: input.status },
      });

      return viewOf(connection);
    },

    async remove(id, userId, meta) {
      if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
      const connection = await ConnectionModel.findOneAndDelete({ _id: id, userId });
      if (connection === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

      audit.record({
        action: 'connection.delete',
        actorUserId: userId,
        targetType: 'connection',
        targetId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    },
  };
};
