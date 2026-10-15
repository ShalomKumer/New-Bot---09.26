import { createHash } from 'node:crypto';
import { Types, type HydratedDocument } from 'mongoose';
import {
  canTransitionConnectionStatus,
  type AuditAction,
  type BotStatus,
  type ConnectionStatus,
  type ExchangeId,
} from '@app/shared';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import {
  AppError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../../platform/http/errors.js';
import { loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import { isDuplicateKeyOn } from '../../platform/db/mongo-errors.js';
import { findOneOrThrow } from '../../platform/db/find-or-throw.js';
import type { ExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import { createAuditService } from '../audit/audit.service.js';
import { createLegalService } from '../legal/legal.service.js';
import { BotModel, type Bot } from '../bots/bot.model.js';
import { UserModel } from '../users/user.model.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ConnectionModel, type Connection } from './connection.model.js';
import type {
  ChangeConnectionStatusInput,
  CheckConnectionAccountInput,
  CreateConnectionInput,
  RenameConnectionAccountInput,
  ReplaceConnectionKeyInput,
  SwitchConnectionAccountInput,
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

/**
 * The key belongs to the sub-account the bot already runs on: that is replacing a key, not moving
 * the bot. Said plainly, because it is the user's own account.
 */
export class SameExchangeAccountError extends AppError {
  constructor() {
    super(
      'This key belongs to the sub-account the bot already runs on',
      422,
      'SAME_EXCHANGE_ACCOUNT',
    );
  }
}

/** A signal is being executed for this bot right now; the move waits for it, never the other way. */
export class SignalInProgressError extends AppError {
  constructor() {
    super('A signal is being executed for this bot right now', 409, 'SIGNAL_IN_PROGRESS');
  }
}

const alreadyConnectedToBot = () =>
  new ConflictError('Already connected to this bot', 'ALREADY_CONNECTED_TO_BOT');

const exchangeAccountTaken = () =>
  new ConflictError('This exchange sub-account is already connected', 'EXCHANGE_ACCOUNT_TAKEN');

const accountChanged = () =>
  new ConflictError(
    "This bot's account just changed - check it and try again",
    'ACCOUNT_CHANGED_CONCURRENTLY',
  );

/**
 * What a user may know about the bot behind their own connection. It exists so
 * "my bots" can name the strategy - and say it was switched off - even after the
 * strategy left the catalog, and so the page that moves a bot knows which exchanges it may offer
 * without asking the catalog (which lists active strategies only). A closed list of fields: never
 * the key, the webhook secret, or who created it.
 */
export interface ConnectionBotSummary {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly status: BotStatus;
  readonly supportedExchanges: readonly ExchangeId[];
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
  /** Which sub-account this is, as an opaque tag - see `accountTokenOf`. */
  readonly token: string;
}

/**
 * An opaque tag of WHICH sub-account a bot runs on. It changes when the bot is moved and not when a
 * key is replaced or the account renamed. A page hands it back to say "this is the account I showed
 * the user", so a move confirmed on a stale screen is refused instead of leaving funds behind on an
 * account the user never saw. The exchange's own id is never sent; the tag is a plain hash of it
 * (with the bot's id and the exchange), so it is not secret from whoever holds the bot's id - an
 * exchange id is short and could be guessed back out of it. It is returned only to the bot's
 * owner, who can read that id in their own exchange account. If an exchange id ever becomes
 * sensitive, key this hash (HMAC) with a server secret - see docs/roadmap.md.
 */
export const accountTokenOf = ({
  _id,
  account,
}: Pick<HydratedDocument<Connection>, '_id' | 'account'>): string =>
  createHash('sha256')
    .update(`${_id.toString()}:${account.exchange}:${account.exchangeUid}`)
    .digest('hex')
    .slice(0, 32);

/** A lock that is still in the future: a signal is being executed. Missing, null or lapsed is free. */
const isLocked = (lockUntil: Date | null | undefined, now: Date): boolean =>
  lockUntil !== null && lockUntil !== undefined && lockUntil > now;

/** A connection as the API returns it: the stored link plus its bot's and its account's summary. */
export type ConnectionView = Omit<ReturnType<HydratedDocument<Connection>['toJSON']>, 'account'> & {
  readonly account: ConnectionAccountSummary;
  readonly bot: ConnectionBotSummary | null;
};

const BOT_SUMMARY_FIELDS = 'name symbol timeframe status supportedExchanges';

const toBotSummary = (
  bot: Pick<
    HydratedDocument<Bot>,
    '_id' | 'name' | 'symbol' | 'timeframe' | 'status' | 'supportedExchanges'
  >,
): ConnectionBotSummary => ({
  id: bot._id.toString(),
  name: bot.name,
  symbol: bot.symbol,
  timeframe: bot.timeframe,
  status: bot.status as BotStatus,
  supportedExchanges: [...bot.supportedExchanges] as ExchangeId[],
});

const toAccountSummary = (connection: HydratedDocument<Connection>): ConnectionAccountSummary => ({
  exchange: connection.account.exchange as ExchangeId,
  label: connection.account.label,
  subAccountRef: connection.account.subAccountRef,
  isUsable: connection.account.isUsable,
  token: accountTokenOf(connection),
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
  /** Whether a key could become the bot's new account. Writes nothing. */
  checkAccount(
    id: string,
    input: CheckConnectionAccountInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<void>;
  /** Moves the bot to another sub-account, on this exchange or another, in one atomic write. */
  switchAccount(
    id: string,
    input: SwitchConnectionAccountInput,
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

/** Whether a bot already runs on this sub-account - this user's or anyone's. One rule for starting and for moving a bot. */
const isSubAccountHeld = async (exchange: ExchangeId, exchangeUid: string): Promise<boolean> =>
  (await ConnectionModel.exists({
    'account.exchange': exchange,
    'account.exchangeUid': exchangeUid,
  })) !== null;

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
  const legal = createLegalService({ logger });

  /** Records why a request on a bot's account was refused, against the bot it was for. */
  const failureRecorder =
    (
      action: AuditAction,
      current: HydratedDocument<Connection>,
      userId: string,
      meta: RequestMeta,
      exchange: ExchangeId,
    ) =>
    (reason: string): void =>
      audit.record({
        action,
        outcome: 'failure',
        actorUserId: userId,
        targetType: 'connection',
        targetId: current._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason, exchange },
      });

  /**
   * Everything that decides whether a key may become the new account of the bot `current`, short
   * of writing it - the one place both the check and the move go through, so they cannot disagree.
   * Nothing here needs the exchange until the cheap, local refusals have had their say, and the
   * answer for a sub-account that is not free is the same whoever holds it.
   */
  const verifyNewAccount = async (
    current: HydratedDocument<Connection>,
    input: CheckConnectionAccountInput,
    failure: (reason: string) => void,
  ): Promise<string> => {
    // A strategy that cannot be found cannot say what it supports: closed, like everything here.
    const bot = await BotModel.findById(current.botId).select('supportedExchanges');
    if (bot === null || !bot.supportedExchanges.includes(input.exchange)) {
      throw new ExchangeNotSupportedByBotError();
    }

    // The same check as starting a bot, withdrawal rule included: there is one door for keys.
    let exchangeUid: string;
    try {
      ({ exchangeUid } = await verifyExchangeKey({
        adapters,
        logger,
        exchange: input.exchange,
        credentials: { apiKey: input.apiKey, apiSecret: input.apiSecret },
      }));
    } catch (error) {
      if (error instanceof WithdrawalPermissionError) failure('withdrawal_permission');
      throw error;
    }

    // The account the bot is already on is not "another account": that is replacing a key.
    if (
      input.exchange === current.account.exchange &&
      exchangeUid === current.account.exchangeUid
    ) {
      failure('same_sub_account');
      throw new SameExchangeAccountError();
    }

    // Early and friendly; the unique index is what really decides, at the write.
    if (await isSubAccountHeld(input.exchange, exchangeUid)) {
      failure('sub_account_already_connected');
      throw exchangeAccountTaken();
    }

    return exchangeUid;
  };

  return {
    async create(input, userId, meta) {
      // Everything that does not need the exchange is settled first: a request that cannot
      // succeed never sends the key anywhere. That includes the risk disclosure: a page that showed
      // an old text starts nothing.
      legal.assertCurrent({ risk: input.riskAccepted });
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

      /** The sub-account is already connected: the answer is the same whether this is seen early or at the write. */
      const refuseTakenAccount = async (): Promise<never> => {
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
        throw exchangeAccountTaken();
      };

      // Early, so a start that cannot succeed leaves no proof behind; the unique index still has the
      // last word at the write (a race between two starts).
      if (await isSubAccountHeld(input.exchange, exchangeUid)) return refuseTakenAccount();

      const _id = new Types.ObjectId();
      const verifiedAt = new Date();
      // The proof goes first, under the id the bot is about to get: a bot never exists without it,
      // and if this write fails nothing is started. (A start that fails after this leaves a row for a
      // bot that was never saved - the click did happen.)
      await legal.recordRisk(
        userId,
        { connectionId: _id, strategyId: bot._id, exchange: input.exchange },
        input.riskAccepted,
        meta,
      );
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

        // The exchange was asked and the proof was written while the account may have been claimed for
        // deletion (`account-erasure.ts` erases the bots of a closing account, but only those that exist
        // when it runs). A bot is never left running for an account that is going away: look again, now
        // that it exists, and take it back out if the owner is no longer active.
        if ((await UserModel.exists({ _id: userId, status: 'active' })) === null) {
          await ConnectionModel.deleteOne({ _id });
          audit.record({
            action: 'connection.create',
            outcome: 'failure',
            actorUserId: userId,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason: 'account_not_active', exchange: input.exchange },
          });
          throw new UnauthorizedError();
        }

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
        if (isDuplicateKeyOn(error, 'account.exchangeUid')) return refuseTakenAccount();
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

      const failure = failureRecorder('connection.key_replace', current, userId, meta, exchange);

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
      // just accepted this key. The exchange and the uid are in the filter so the key can only
      // ever land on the account it was verified against - a bot can be moved to another account
      // (even one with the same uid on another exchange) while the exchange is being asked.
      const connection = await ConnectionModel.findOneAndUpdate(
        { _id: id, userId, 'account.exchange': exchange, 'account.exchangeUid': exchangeUid },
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
      // Nothing matched: the bot was deleted while the exchange was being asked, or it was moved to
      // another account. Say which.
      if (connection === null) {
        if ((await ConnectionModel.exists({ _id: current._id, userId })) !== null) {
          failure('account_changed_concurrently');
          throw accountChanged();
        }
        throw new NotFoundError(NOT_FOUND_MESSAGE);
      }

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

    async checkAccount(id, input, userId, meta) {
      // The owner check comes first: someone else's bot is a 404 before the key goes anywhere.
      const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
      await verifyNewAccount(
        current,
        input,
        failureRecorder('connection.account_check', current, userId, meta, input.exchange),
      );
    },

    async switchAccount(id, input, userId, meta) {
      const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
      const failure = failureRecorder(
        'connection.account_switch',
        current,
        userId,
        meta,
        input.exchange,
      );

      // Two refusals that need nothing from the exchange, so the key goes nowhere for them. The
      // user confirmed a screen that named an account: if the bot is on another one by now (moved
      // from another tab, or by an earlier request whose answer got lost), moving it again would
      // leave whatever is on that account behind without the user ever having seen it. And a
      // signal in flight goes first. The write's filter decides both again, atomically.
      if (input.expectedAccount !== accountTokenOf(current)) {
        failure('account_changed_concurrently');
        throw accountChanged();
      }
      if (isLocked(current.signalLockUntil, new Date())) {
        failure('signal_in_progress');
        throw new SignalInProgressError();
      }

      // Verified again, here: "already checked" from the browser is never taken on trust.
      const exchangeUid = await verifyNewAccount(current, input, failure);

      const now = new Date();
      // The whole account, written as one value: nothing of the old one - key, secret, uid, a
      // stale error mark - can survive next to the new one.
      const account = {
        exchange: input.exchange,
        label: input.label,
        subAccountRef: input.subAccountRef,
        exchangeUid,
        ...encryptCredentials(encryptionKey, current._id.toString(), input),
        permissions: { canTrade: true, canWithdraw: false, verifiedAt: now },
        isUsable: true,
        lastVerifiedAt: now,
      };

      let connection: HydratedDocument<Connection> | null;
      try {
        // ONE update. It only lands if the bot is still on the account the user was shown, and no
        // signal is being executed for it: so an order is never placed on the account the user
        // just left, and a second move cannot overwrite the first. The bot's status is not touched -
        // an active bot stays active, a paused one stays paused.
        connection = await ConnectionModel.findOneAndUpdate(
          {
            _id: current._id,
            userId,
            'account.exchange': current.account.exchange,
            'account.exchangeUid': current.account.exchangeUid,
            signalLockUntil: { $not: { $gt: now } },
          },
          { $set: { account } },
          { returnDocument: 'after' },
        );
      } catch (error) {
        if (isDuplicateKeyOn(error, 'account.exchangeUid')) {
          // Someone took the sub-account between the check above and this write.
          failure('sub_account_already_connected');
          throw exchangeAccountTaken();
        }
        throw error;
      }

      if (connection === null) {
        // Nothing matched. Say which of the reasons it was, instead of a vague "changed".
        const latest = await ConnectionModel.findOne({ _id: current._id, userId }).select(
          'account.exchange account.exchangeUid',
        );
        if (latest === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
        if (
          latest.account.exchange !== current.account.exchange ||
          latest.account.exchangeUid !== current.account.exchangeUid
        ) {
          failure('account_changed_concurrently');
          throw accountChanged();
        }
        // The account is the one the user was shown, so what stood in the way is the lock. (If it
        // lapsed in the meantime, the advice is the same and now right: press again.)
        failure('signal_in_progress');
        throw new SignalInProgressError();
      }

      audit.record({
        action: 'connection.account_switch',
        actorUserId: userId,
        targetType: 'connection',
        targetId: connection._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
        // The exchange's own ids are not secrets and never reach a client; they are what settles
        // "which sub-account was the bot trading on, and when" if that is ever disputed.
        metadata: {
          fromExchange: current.account.exchange,
          fromExchangeUid: current.account.exchangeUid,
          toExchange: input.exchange,
          toExchangeUid: exchangeUid,
        },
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
