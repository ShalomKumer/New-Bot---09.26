import { Types, type HydratedDocument } from 'mongoose';
import { canTransitionConnectionStatus, type ConnectionStatus, type ExchangeId } from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import { AppError, ConflictError, NotFoundError } from '../../platform/http/errors.js';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import { findOneOrThrow } from '../../platform/db/find-or-throw.js';
import { createAuditService } from '../audit/audit.service.js';
import { BotModel } from '../bots/bot.model.js';
import { ExchangeAccountModel } from '../exchange-accounts/exchange-account.model.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ConnectionModel, type Connection } from './connection.model.js';
import type { ChangeConnectionStatusInput, CreateConnectionInput } from './connection.schemas.js';

const NOT_FOUND_MESSAGE = 'Connection not found';

export class BotNotActiveError extends AppError {
  constructor() {
    super('This bot is not accepting new connections right now', 409, 'BOT_NOT_ACTIVE');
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

export interface ConnectionService {
  create(
    input: CreateConnectionInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<HydratedDocument<Connection>>;
  list(userId: string): Promise<HydratedDocument<Connection>[]>;
  get(id: string, userId: string): Promise<HydratedDocument<Connection>>;
  changeStatus(
    id: string,
    input: ChangeConnectionStatusInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<HydratedDocument<Connection>>;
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

        return connection;
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          throw new ConflictError('This connection already exists', 'CONNECTION_CONFLICT');
        }
        throw error;
      }
    },

    list: (userId) => ConnectionModel.find({ userId }).sort({ createdAt: -1 }),

    get: (id, userId) => findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE),

    async changeStatus(id, input, userId, meta) {
      const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
      const from = current.status as ConnectionStatus;
      if (!canTransitionConnectionStatus(from, input.status)) {
        throw new ConflictError(
          `A connection cannot move from "${from}" to "${input.status}"`,
          'INVALID_STATUS_TRANSITION',
        );
      }

      // Condition the write on the status just validated, so a concurrent
      // change (e.g. the system disabling it) can't be silently overwritten.
      const connection = await ConnectionModel.findOneAndUpdate(
        { _id: id, userId, status: from },
        { $set: { status: input.status } },
        { returnDocument: 'after' },
      );
      if (connection === null) {
        throw new ConflictError(
          "This connection's status just changed - check it and try again",
          'STATUS_CHANGED_CONCURRENTLY',
        );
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

      return connection;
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
