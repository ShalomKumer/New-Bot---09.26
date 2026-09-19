import { Types, type HydratedDocument } from 'mongoose';
import { canTransitionConnectionStatus, type ConnectionStatus, type ExchangeId } from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import { AppError, ConflictError, NotFoundError } from '../../platform/http/errors.js';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import { createAuditService } from '../audit/audit.service.js';
import { BotModel } from '../bots/bot.model.js';
import { ExchangeAccountModel } from '../exchange-accounts/exchange-account.model.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ConnectionModel, type Connection } from './connection.model.js';
import type { ChangeConnectionStatusInput, CreateConnectionInput } from './connection.schemas.js';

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

const findOwnedOrThrow = async (
  id: string,
  userId: string,
): Promise<HydratedDocument<Connection>> => {
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Connection not found');
  const connection = await ConnectionModel.findOne({ _id: id, userId });
  if (connection === null) throw new NotFoundError('Connection not found');
  return connection;
};

export const createConnectionService = ({ logger }: { logger: Logger }): ConnectionService => {
  const audit = createAuditService(logger);

  return {
    async create(input, userId, meta) {
      const bot = await BotModel.findById(input.botId);
      if (bot === null) throw new NotFoundError('Bot not found');
      if (bot.status !== 'active') throw new BotNotActiveError();

      const account = await ExchangeAccountModel.findOne({
        _id: input.exchangeAccountId,
        userId,
      });
      if (account === null) throw new NotFoundError('Exchange account not found');
      if (!account.isUsable) throw new ExchangeAccountNotUsableError();
      if (!bot.supportedExchanges.includes(account.exchange as ExchangeId)) {
        throw new ExchangeNotSupportedByBotError();
      }

      if ((await ConnectionModel.exists({ userId, botId: bot._id })) !== null) {
        throw new ConflictError('Already connected to this bot', 'ALREADY_CONNECTED_TO_BOT');
      }
      if ((await ConnectionModel.exists({ exchangeAccountId: account._id })) !== null) {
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

    get: (id, userId) => findOwnedOrThrow(id, userId),

    async changeStatus(id, input, userId, meta) {
      const connection = await findOwnedOrThrow(id, userId);
      const from = connection.status as ConnectionStatus;
      if (!canTransitionConnectionStatus(from, input.status)) {
        throw new ConflictError(
          `A connection cannot move from "${from}" to "${input.status}"`,
          'INVALID_STATUS_TRANSITION',
        );
      }

      connection.status = input.status;
      await connection.save();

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
      const connection = await findOwnedOrThrow(id, userId);
      await connection.deleteOne();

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
