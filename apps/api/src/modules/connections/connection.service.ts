import { Types, type HydratedDocument } from 'mongoose';
import {
  canTransitionConnectionStatus,
  type BotStatus,
  type ConnectionStatus,
  type ExchangeId,
} from '@app/shared';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { AppError, ConflictError, NotFoundError } from '../../platform/http/errors.js';
import { loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import { isDuplicateKeyOn } from '../../platform/db/mongo-errors.js';
import { findOneOrThrow } from '../../platform/db/find-or-throw.js';
import type { ExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import { createAuditService } from '../audit/audit.service.js';
import { BotModel, type Bot } from '../bots/bot.model.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ConnectionModel, type Connection } from './connection.model.js';
import type {
  ChangeConnectionStatusInput,
  CreateConnectionInput,
  RenameConnectionAccountInput,
  ReplaceConnectionKeyInput,
} from './connection.schemas.js';
import {
  encryptCredentials,
  verifyExchangeKey,
  WithdrawalPermissionError,
} from './exchange-key.js';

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
 * A new key must belong to the sub-account the bot already runs on. Deliberately says nothing
 * about the account it does belong to - least of all whether another bot runs on it.
 */
export class ExchangeAccountMismatchError extends AppError {
  constructor() {
    super('This key belongs to a different exchange sub-account', 422, 'EXCHANGE_ACCOUNT_MISMATCH');
  }
}

const alreadyConnectedToBot = () =>
  new ConflictError('Already connected to this bot', 'ALREADY_CONNECTED_TO_BOT');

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

/**
 * What the owner sees of the sub-account their bot runs on. A closed list of fields: never the
 * keys, and never the exchange's own id for the account - nothing in the product shows it.
 */
export interface ConnectionAccountSummary {
  readonly exchange: ExchangeId;
  readonly label: string;
  readonly subAccountRef: string;
  readonly isUsable: boolean;
}

/** A connection as the API returns it: the stored link plus its bot's and its account's summary. */
export type ConnectionView = Omit<ReturnType<HydratedDocument<Connection>['toJSON']>, 'account'> & {
  readonly account: ConnectionAccountSummary;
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

const toAccountSummary = ({ account }: HydratedDocument<Connection>): ConnectionAccountSummary => ({
  exchange: account.exchange as ExchangeId,
  label: account.label,
  subAccountRef: account.subAccountRef,
  isUsable: account.isUsable,
});

const toView = (
  connection: HydratedDocument<Connection>,
  bots: ReadonlyMap<string, ConnectionBotSummary>,
): ConnectionView => ({
  ...connection.toJSON(),
  account: toAccountSummary(connection),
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
  renameAccount(
    id: string,
    input: RenameConnectionAccountInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<ConnectionView>;
  replaceKey(
    id: string,
    input: ReplaceConnectionKeyInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<ConnectionView>;
  changeStatus(
    id: string,
    input: ChangeConnectionStatusInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<ConnectionView>;
  remove(id: string, userId: string, meta: RequestMeta): Promise<void>;
}

export const createConnectionService = ({
  env,
  logger,
  adapters,
}: {
  env: Env;
  logger: Logger;
  adapters: ExchangeAdapterRegistry;
}): ConnectionService => {
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
  const audit = createAuditService(logger);

  return {
    async create(input, userId, meta) {
      // Everything that does not need the exchange is settled first: a request that cannot
      // succeed never sends the key anywhere.
      // Independent reads, fetched together; the errors still come bot-first.
      const [bot, alreadyRunning] = await Promise.all([
        BotModel.findById(input.botId),
        ConnectionModel.exists({ userId, botId: input.botId }),
      ]);
      if (bot === null) throw new NotFoundError('Bot not found');
      if (bot.status !== 'active') throw new BotNotActiveError();
      if (!bot.supportedExchanges.includes(input.exchange)) {
        throw new ExchangeNotSupportedByBotError();
      }
      if (alreadyRunning !== null) throw alreadyConnectedToBot();

      let exchangeUid: string;
      try {
        ({ exchangeUid } = await verifyExchangeKey({
          adapters,
          logger,
          exchange: input.exchange,
          credentials: { apiKey: input.apiKey, apiSecret: input.apiSecret },
        }));
      } catch (error) {
        if (error instanceof WithdrawalPermissionError) {
          audit.record({
            action: 'connection.create',
            outcome: 'failure',
            actorUserId: userId,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason: 'withdrawal_permission', exchange: input.exchange },
          });
        }
        throw error;
      }

      const _id = new Types.ObjectId();
      const verifiedAt = new Date();
      try {
        // One write: the bot and its sub-account, keys included, exist together or not at all.
        const connection = await ConnectionModel.create({
          _id,
          userId: new Types.ObjectId(userId),
          botId: bot._id,
          account: {
            exchange: input.exchange,
            label: input.label,
            subAccountRef: input.subAccountRef,
            exchangeUid,
            ...encryptCredentials(encryptionKey, _id.toString(), input),
            permissions: { canTrade: true, canWithdraw: false, verifiedAt },
            lastVerifiedAt: verifiedAt,
          },
        });

        audit.record({
          action: 'connection.create',
          actorUserId: userId,
          targetType: 'connection',
          targetId: connection._id.toString(),
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { botId: bot._id.toString(), exchange: input.exchange },
        });

        return toView(connection, new Map([[bot._id.toString(), toBotSummary(bot)]]));
      } catch (error) {
        if (isDuplicateKeyOn(error, 'account.exchangeUid')) {
          // A double submit by this very user (same key, same strategy) violates both unique
          // indexes, and MongoDB names whichever it checks first: it is not a key held elsewhere,
          // and must not be recorded as one.
          if ((await ConnectionModel.exists({ userId, botId: bot._id })) !== null) {
            throw alreadyConnectedToBot();
          }
          // Someone else runs a bot on it (or this user, on another strategy). Both get the same
          // answer, and both are recorded: a key for a sub-account that is already connected
          // elsewhere is worth knowing about.
          audit.record({
            action: 'connection.create',
            outcome: 'failure',
            actorUserId: userId,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason: 'sub_account_already_connected', exchange: input.exchange },
          });
          throw new ConflictError(
            'This exchange sub-account is already connected',
            'EXCHANGE_ACCOUNT_TAKEN',
          );
        }
        // The (user, strategy) index: a second request for the same strategy won the race. Any
        // other duplicate is not that, and must not be told to the user as if it were.
        if (isDuplicateKeyOn(error, 'botId')) throw alreadyConnectedToBot();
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

    async renameAccount(id, input, userId, meta) {
      if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
      const connection = await ConnectionModel.findOneAndUpdate(
        { _id: id, userId },
        { $set: { 'account.label': input.label } },
        { returnDocument: 'after' },
      );
      if (connection === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

      audit.record({
        action: 'connection.account_rename',
        actorUserId: userId,
        targetType: 'connection',
        targetId: connection._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return viewOf(connection);
    },

    async replaceKey(id, input, userId, meta) {
      // The owner check comes first: a bot that is not the caller's is a 404 before the key goes
      // anywhere near the exchange.
      const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
      const exchange = current.account.exchange as ExchangeId;

      const failure = (reason: string) =>
        audit.record({
          action: 'connection.key_replace',
          outcome: 'failure',
          actorUserId: userId,
          targetType: 'connection',
          targetId: current._id.toString(),
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason, exchange },
        });

      // The same check as starting a bot, withdrawal rule included: there is one door for keys.
      let exchangeUid: string;
      try {
        ({ exchangeUid } = await verifyExchangeKey({
          adapters,
          logger,
          exchange,
          credentials: { apiKey: input.apiKey, apiSecret: input.apiSecret },
        }));
      } catch (error) {
        if (error instanceof WithdrawalPermissionError) failure('withdrawal_permission');
        throw error;
      }

      // A different sub-account is not a new key, it is another feature. Refusing it here also
      // keeps the one-sub-account-one-bot rule: only the account's own uid ever matches.
      if (exchangeUid !== current.account.exchangeUid) {
        failure('different_sub_account');
        throw new ExchangeAccountMismatchError();
      }

      const verifiedAt = new Date();
      const secrets = encryptCredentials(encryptionKey, current._id.toString(), input);
      // One update for everything: a reader sees the old pair or the new pair, never a key from
      // one and a secret from the other. The bot's own status is not touched - a paused bot stays
      // paused, and only its owner turns it on. `isUsable` comes back because the exchange has
      // just accepted this key. The uid is in the filter so the key can only ever land on the
      // account it was verified against.
      const connection = await ConnectionModel.findOneAndUpdate(
        { _id: id, userId, 'account.exchangeUid': exchangeUid },
        {
          $set: {
            'account.apiKeyEncrypted': secrets.apiKeyEncrypted,
            'account.apiSecretEncrypted': secrets.apiSecretEncrypted,
            'account.isUsable': true,
            'account.permissions.canTrade': true,
            'account.permissions.canWithdraw': false,
            'account.permissions.verifiedAt': verifiedAt,
            'account.lastVerifiedAt': verifiedAt,
          },
        },
        { returnDocument: 'after' },
      );
      // Nothing matched: the bot was deleted while the exchange was being asked. (Its uid never
      // changes, so nothing else can make the filter miss.)
      if (connection === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

      audit.record({
        action: 'connection.key_replace',
        actorUserId: userId,
        targetType: 'connection',
        targetId: connection._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { exchange },
      });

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

      // Turning a bot ON is held to the same rules as starting one: its strategy must be
      // active (an admin may have switched it off - only the owner turns a bot back on, and
      // only once the strategy is back) and its account must be usable. Turning one OFF is
      // always allowed.
      const turningOn = input.status === 'active';
      if (turningOn) {
        const bot = await BotModel.findById(current.botId).select('status');
        if (bot === null || bot.status !== 'active') throw new BotNotActiveError();
        if (!current.account.isUsable) throw new ExchangeAccountNotUsableError();
      }

      // Condition the write on what was just validated, so a concurrent change (the system
      // disabling it, or marking its account unusable) can't be silently overwritten.
      // The owner acting clears any "the system paused this" reason.
      const connection = await ConnectionModel.findOneAndUpdate(
        { _id: id, userId, status: from, ...(turningOn ? { 'account.isUsable': true } : {}) },
        { $set: { status: input.status }, $unset: { pauseReason: 1 } },
        { returnDocument: 'after' },
      );
      if (connection === null) {
        // Nothing matched: either the status moved, or - turning on - the account stopped being
        // usable between the check and the write. Say which, instead of a vague "changed".
        if (turningOn) {
          const now = await ConnectionModel.exists({
            _id: id,
            userId,
            status: from,
            'account.isUsable': false,
          });
          if (now !== null) throw new ExchangeAccountNotUsableError();
        }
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
      if (turningOn) {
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
      // The sub-account and its keys live inside the bot: they go in this same delete, and the
      // sub-account is free to be connected again.
      const connection = await ConnectionModel.findOneAndDelete({ _id: id, userId });
      if (connection === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

      audit.record({
        action: 'connection.delete',
        actorUserId: userId,
        targetType: 'connection',
        targetId: connection._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    },
  };
};
