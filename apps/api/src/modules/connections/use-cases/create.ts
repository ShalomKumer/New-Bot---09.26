import { Types } from 'mongoose';
import { DEFAULT_EXCHANGE_NETWORK, type ExchangeNetwork } from '@app/shared';
import type { Logger } from '../../../platform/logger.js';
import { NotFoundError, UnauthorizedError } from '../../../platform/http/errors.js';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import type { ExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { LegalService } from '../../legal/legal.service.js';
import { BotModel } from '../../bots/bot.model.js';
import { UserModel } from '../../users/user.model.js';
import {
  alreadyConnectedToBot,
  BotNotActiveError,
  exchangeAccountTaken,
  ExchangeNotSupportedByBotError,
} from '../connection.errors.js';
import { isSubAccountHeld, toBotSummary, toView } from '../connection.helpers.js';
import { ConnectionModel } from '../connection.model.js';
import type { ConnectionService } from '../connection.types.js';
import {
  encryptCredentials,
  verifyExchangeKey,
  WithdrawalPermissionError,
} from '../exchange-key.js';

export interface CreateConnectionDependencies {
  readonly adapters: ExchangeAdapterRegistry;
  readonly logger: Logger;
  readonly audit: AuditService;
  readonly legal: LegalService;
  readonly encryptionKey: Buffer;
}

/**
 * Starts a bot. Everything that needs nothing from the exchange is settled first (the risk disclosure, the strategy, a
 * bot already running), so a request that cannot succeed never sends the key anywhere; then the key is checked, the risk
 * proof is written under the id the bot is about to get, and the bot and its sub-account are written in one write.
 */
export const createCreateConnection =
  ({
    adapters,
    logger,
    audit,
    legal,
    encryptionKey,
  }: CreateConnectionDependencies): ConnectionService['create'] =>
  async (input, userId, meta) => {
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

    // Every bot starts on the testnet until the real exchange is chosen on purpose (the owner gate, a later chunk of this branch).
    const network: ExchangeNetwork = DEFAULT_EXCHANGE_NETWORK;
    let exchangeUid: string;
    try {
      ({ exchangeUid } = await verifyExchangeKey({
        adapters,
        logger,
        exchange: input.exchange,
        network,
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
    if (await isSubAccountHeld(input.exchange, network, exchangeUid)) return refuseTakenAccount();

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
        mode: input.mode,
        account: {
          exchange: input.exchange,
          network,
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
        metadata: {
          botId: bot._id.toString(),
          exchange: input.exchange,
          network,
          mode: connection.mode,
        },
      });

      return toView(connection, new Map([[bot._id.toString(), toBotSummary(bot)]]));
    } catch (error) {
      if (isDuplicateKeyOn(error, 'account.exchangeUid')) return refuseTakenAccount();
      // The (user, strategy) index: a second request for the same strategy won the race. Any
      // other duplicate is not that, and must not be told to the user as if it were.
      if (isDuplicateKeyOn(error, 'botId')) throw alreadyConnectedToBot();
      throw error;
    }
  };
