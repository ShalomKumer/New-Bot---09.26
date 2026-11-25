import type { QueryFilter, Types } from 'mongoose';
import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import type { Connection } from '../../../platform/db/models.js';
import { ConnectionModel } from '../../../platform/db/models.js';
import { BOT_LOCK_MS } from '../engine.constants.js';

/** The sub-account an order was made for: the bot must still be on it - on its exchange, its network and its id - for anything to be sent. */
export interface LockedAccount {
  readonly exchange: ExchangeId;
  readonly network: ExchangeNetwork;
  readonly exchangeUid: string;
}

/** A bot the worker holds. `until` is the exact value written, so a release frees only this lock and never one another worker took later. */
export interface BotLock {
  readonly connectionId: Types.ObjectId;
  readonly until: Date;
}

/** Why a bot could not be taken: another worker holds it, or something about the bot itself stands in the way. */
export type BlockedReason =
  'locked' | 'gone' | 'account_changed' | 'not_active' | 'account_unusable' | 'mode_changed';

interface BotRequest {
  readonly connectionId: Types.ObjectId;
  /** The account the order was made for. */
  readonly account: LockedAccount;
  /**
   * True for an order that was never sent: the bot must be `active` and its account usable, and the filter says so atomically.
   * False for one that was sent: the bot is taken even when paused, because the exchange must still be asked what became of the order.
   */
  readonly requireActive: boolean;
  /**
   * True for an AUTOMATIC order that was never sent: the bot must still be `auto`. An owner who made the bot manual has asked that nothing
   * goes out without them, and an order already written (valid ten minutes, or waiting for a retry) must not go out after that. An order
   * made from an approval is the owner's own decision and does not ask it; nor does one that was sent (it is only asked about).
   */
  readonly requireAuto?: boolean;
}

/**
 * Takes a bot for the worker (`Connection.signalLockUntil`) in ONE atomic update, written with the DATABASE's clock (`$$NOW`): the
 * filter asks that the lock is free or lapsed, that the bot is still on the account the order was made for, and - for an order that was
 * never sent - that it is `active` with a usable account. So whatever was checked before, it is checked again here, inside the claim
 * (docs/engine.md, "Rules every branch keeps", 9); and moving the bot to another account is refused while the lock holds, so an order is
 * never sent to the account the owner just left.
 *
 * Null means it was not taken; `diagnoseBlockedBot` says why.
 */
export const acquireBotLock = async ({
  connectionId,
  account,
  requireActive,
  requireAuto = false,
}: BotRequest): Promise<BotLock | null> => {
  const filter: QueryFilter<Connection> = {
    _id: connectionId,
    'account.exchange': account.exchange,
    'account.network': account.network,
    'account.exchangeUid': account.exchangeUid,
    ...(requireActive ? { status: 'active', 'account.isUsable': true } : {}),
    ...(requireAuto ? { mode: 'auto' } : {}),
    // Free: no lock, a null one, or one that ran out - all against the database's own clock.
    $expr: { $lte: [{ $ifNull: ['$signalLockUntil', new Date(0)] }, '$$NOW'] },
  };
  const taken = await ConnectionModel.findOneAndUpdate(
    filter,
    // An update pipeline, so that the new expiry is computed by the database from its own clock.
    [{ $set: { signalLockUntil: { $add: ['$$NOW', BOT_LOCK_MS] } } }],
    { returnDocument: 'after', updatePipeline: true, projection: { signalLockUntil: 1 } },
  );
  if (taken?.signalLockUntil === undefined || taken.signalLockUntil === null) return null;
  return { connectionId, until: taken.signalLockUntil };
};

/** Frees the bot, but only if the lock on it is still the one this worker took (a lapsed lock that another worker has since taken is theirs). */
export const releaseBotLock = async (lock: BotLock): Promise<void> => {
  await ConnectionModel.updateOne(
    { _id: lock.connectionId, signalLockUntil: lock.until },
    { $unset: { signalLockUntil: 1 } },
  );
};

/**
 * Why `acquireBotLock` returned null: read the bot again and name the first thing that is wrong, in the order the filter reads it - the bot
 * is gone, it is on another account, it is not `active`, its account is not usable - and `locked` when none of them is, so that all
 * that stands in the way is another worker (or a lock that lapsed in the meantime, and the next tick takes it).
 */
export const diagnoseBlockedBot = async ({
  connectionId,
  account,
  requireActive,
  requireAuto = false,
}: BotRequest): Promise<BlockedReason> => {
  const bot = await ConnectionModel.findById(connectionId)
    .select('status mode account.exchange account.network account.exchangeUid account.isUsable')
    .lean();
  if (bot === null) return 'gone';
  if (
    bot.account.exchange !== account.exchange ||
    bot.account.network !== account.network ||
    bot.account.exchangeUid !== account.exchangeUid
  ) {
    return 'account_changed';
  }
  if (requireActive && bot.status !== 'active') return 'not_active';
  if (requireActive && !bot.account.isUsable) return 'account_unusable';
  if (requireAuto && bot.mode !== 'auto') return 'mode_changed';
  return 'locked';
};
