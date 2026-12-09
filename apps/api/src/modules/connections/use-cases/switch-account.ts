import type { HydratedDocument } from 'mongoose';
import { NotFoundError } from '../../../platform/http/errors.js';
import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import {
  accountChanged,
  exchangeAccountTaken,
  SignalInProgressError,
} from '../connection.errors.js';
import { isLocked, viewOf, type FailureRecorder } from '../connection.helpers.js';
import type { AccountTagger } from '../connection.tag.js';
import { ConnectionModel, type Connection } from '../connection.model.js';
import type { ConnectionService } from '../connection.types.js';
import { encryptCredentials } from '../exchange-key.js';
import type { ExchangeNetwork } from '@app/shared';
import type { RealMoneyAccess } from '../network/real-money-access.js';
import type { VerifyNewAccount } from './verify-new-account.js';

export interface SwitchAccountDependencies {
  readonly audit: AuditService;
  readonly encryptionKey: Buffer;
  readonly verifyNewAccount: VerifyNewAccount;
  readonly failureRecorder: FailureRecorder;
  /** The doors of the real exchange: who may use it, and the proof asked of them. */
  readonly realMoney: RealMoneyAccess;
  readonly tagOf: AccountTagger;
}

/**
 * Moves the bot to another sub-account in ONE conditional update: it lands only if the bot is still on the account the
 * user was shown and no signal is being executed for it, so an order is never placed on the account the user just left.
 */
export const createSwitchAccount =
  ({
    audit,
    encryptionKey,
    verifyNewAccount,
    failureRecorder,
    realMoney,
    tagOf,
  }: SwitchAccountDependencies): ConnectionService['switchAccount'] =>
  async (id, input, userId, meta) => {
    const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
    const failure = failureRecorder(
      'connection.account_switch',
      current,
      userId,
      meta,
      input.exchange,
    );

    // A bot of the real market moves only while the site has the real exchange open: otherwise it is refused before anything is read or asked.
    const network = current.account.network as ExchangeNetwork;
    realMoney.assertOpen({ network, refuse: failure });

    // Two refusals that need nothing from the exchange, so the key goes nowhere for them. The
    // user confirmed a screen that named an account: if the bot is on another one by now (moved
    // from another tab, or by an earlier request whose answer got lost), moving it again would
    // leave whatever is on that account behind without the user ever having seen it. And a
    // signal in flight goes first. The write's filter decides both again, atomically.
    if (input.expectedAccount !== tagOf(current)) {
      failure('account_changed_concurrently');
      throw accountChanged();
    }
    if (isLocked(current.signalLockUntil, new Date())) {
      failure('signal_in_progress');
      throw new SignalInProgressError();
    }

    // Verified again, here: "already checked" from the browser is never taken on trust. For a bot of the real market the password and a code are
    // asked INSIDE it, after its own local refusals and before the key goes anywhere, so a request that could not succeed costs no code.
    const exchangeUid = await verifyNewAccount(current, input, failure, () =>
      realMoney.assertOpenWithProof({ network, userId, proof: input, refuse: failure }),
    );

    const now = new Date();
    // The whole account, written as one value: nothing of the old one - key, secret, uid, a
    // stale error mark - can survive next to the new one.
    const account = {
      exchange: input.exchange,
      // The market stays the bot's own: a move is to another sub-account on it, never to the other network (the whole account is written
      // as one value, so a field left out here would be gone from the stored bot).
      network: current.account.network,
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
          'account.network': current.account.network,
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
        'account.exchange account.network account.exchangeUid',
      );
      if (latest === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
      if (
        latest.account.exchange !== current.account.exchange ||
        latest.account.network !== current.account.network ||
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
        network: current.account.network,
        toExchange: input.exchange,
        toExchangeUid: exchangeUid,
      },
    });

    return viewOf(connection, tagOf);
  };
