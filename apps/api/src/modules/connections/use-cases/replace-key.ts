import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import type { Logger } from '../../../platform/logger.js';
import { NotFoundError } from '../../../platform/http/errors.js';
import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import type { ExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import type { AuditService } from '../../audit/audit.service.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import {
  accountChanged,
  ExchangeAccountMismatchError,
  SignalInProgressError,
} from '../connection.errors.js';
import { isLocked, viewOf, type FailureRecorder } from '../connection.helpers.js';
import { ConnectionModel } from '../connection.model.js';
import type { AccountTagger } from '../connection.tag.js';
import type { ConnectionService } from '../connection.types.js';
import {
  assertExchangeAvailable,
  encryptCredentials,
  keyRefusalReason,
  verifyExchangeKey,
} from '../exchange-key.js';
import type { RealMoneyAccess } from '../network/real-money-access.js';

export interface ReplaceKeyDependencies {
  readonly adapters: ExchangeAdapterRegistry;
  readonly logger: Logger;
  readonly audit: AuditService;
  readonly encryptionKey: Buffer;
  readonly failureRecorder: FailureRecorder;
  /** The doors of the real exchange: who may use it, and the proof asked of them. */
  readonly realMoney: RealMoneyAccess;
  readonly tagOf: AccountTagger;
}

/**
 * Replaces the key of the account the bot already runs on. The key goes through the one door for keys (the withdrawal
 * rule included) and must belong to the same sub-account; both keys are written in one update, and only while no signal
 * is being executed for the bot (the worker holds the bot's lock while it trades with the old key, and a refusal of
 * that key must not stop a bot that has just been given a good one).
 *
 * A bot the system stopped for its key is NEVER turned back on by this: it stays `paused` with its reason, and only its
 * owner turns it on (docs/engine.md, "The account monitor"). A bot that is still `active` with an account marked
 * unusable (what a refused order left before the monitor existed) is stopped the same way first.
 */
export const createReplaceKey =
  ({
    adapters,
    logger,
    audit,
    encryptionKey,
    failureRecorder,
    realMoney,
    tagOf,
  }: ReplaceKeyDependencies): ConnectionService['replaceKey'] =>
  async (id, input, userId, meta) => {
    // The owner check comes first: a bot that is not the caller's is a 404 before the key goes
    // anywhere near the exchange.
    const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
    const exchange = current.account.exchange as ExchangeId;
    // A new key is for the market the bot is on: a bot never moves from one network to the other.
    const network = current.account.network as ExchangeNetwork;

    const failure = failureRecorder('connection.key_replace', current, userId, meta, exchange);

    // A bot of the real market takes a new key from its owner only, with the password and a code, before the key goes anywhere - and only when
    // this server has an adapter for the market, so nothing is spent on a request that could not succeed. The owner is asked about first: anyone
    // else hears the same refusal whether or not the market is switched on.
    realMoney.assertOwner({ network, userId, refuse: failure });
    assertExchangeAvailable({ adapters, exchange, network });
    // A signal in flight goes first, and the key goes nowhere for it: a refusal that needs nothing from the exchange is decided before the
    // owner is asked for a code. The write's filter decides it again, atomically.
    if (isLocked(current.signalLockUntil, new Date())) {
      failure('signal_in_progress');
      throw new SignalInProgressError();
    }
    await realMoney.assertOwnerWithProof({ network, userId, proof: input, refuse: failure });

    // The same check as starting a bot, withdrawal rule included: there is one door for keys.
    let exchangeUid: string;
    try {
      ({ exchangeUid } = await verifyExchangeKey({
        adapters,
        logger,
        exchange,
        network,
        credentials: { apiKey: input.apiKey, apiSecret: input.apiSecret },
      }));
    } catch (error) {
      const reason = keyRefusalReason(error);
      if (reason !== undefined) failure(reason);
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
    const account = {
      _id: id,
      userId,
      'account.exchange': exchange,
      'account.network': network,
      'account.exchangeUid': exchangeUid,
    };
    // A bot that is still `active` with an unusable account was refused its key by an order before the monitor existed: nothing stopped it.
    // It is stopped now, BEFORE the new key makes its account usable again - the other order would let it trade the moment the key lands.
    // (A healthy bot costs no extra write: the one below is its only one.)
    const leftOver = current.status === 'active' && !current.account.isUsable;
    const stopped = leftOver
      ? await ConnectionModel.updateOne(
          { ...account, status: 'active', 'account.isUsable': false },
          { $set: { status: 'paused', pauseReason: 'key_rejected' } },
        )
      : null;
    // One update for everything: a reader sees the old pair or the new pair, never a key from
    // one and a secret from the other. The bot's own status is not touched - a paused bot stays
    // paused (with the reason the system gave it), and only its owner turns it on. `isUsable` comes
    // back because the exchange has just accepted this key. The exchange and the uid are in the
    // filter so the key can only ever land on the account it was verified against - a bot can be
    // moved to another account (even one with the same uid on another exchange) while the
    // exchange is being asked - and the lock is in it so the key never lands under a trade in flight.
    const connection = await ConnectionModel.findOneAndUpdate(
      { ...account, signalLockUntil: { $not: { $gt: verifiedAt } } },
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
    // Nothing matched: the bot was deleted while the exchange was being asked, it was moved to another account, or a signal
    // began to be executed for it. Say which.
    if (connection === null) {
      const latest = await ConnectionModel.findOne({ _id: current._id, userId }).select(
        'account.exchange account.network account.exchangeUid',
      );
      if (latest === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
      if (
        latest.account.exchange !== exchange ||
        latest.account.network !== network ||
        latest.account.exchangeUid !== exchangeUid
      ) {
        failure('account_changed_concurrently');
        throw accountChanged();
      }
      failure('signal_in_progress');
      throw new SignalInProgressError();
    }

    audit.record({
      action: 'connection.key_replace',
      actorUserId: userId,
      targetType: 'connection',
      targetId: connection._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { exchange, network, ...(stopped?.modifiedCount === 1 ? { paused: true } : {}) },
    });

    return viewOf(connection, tagOf);
  };
