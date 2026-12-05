import { ConnectionModel } from '../../../platform/db/models.js';
import { BALANCE_READ_EVERY_MS, BALANCE_RETRY_AFTER_MS } from '../engine.constants.js';
import type { DueBalance } from './claim-due-balance.js';

/** What a write needs of a claimed bot: which sub-account it was asked about, and the claim's own two times. */
type Target = Pick<
  DueBalance,
  'connectionId' | 'exchange' | 'network' | 'exchangeUid' | 'claimedAt' | 'leaseUntil'
>;

/** The bot while it is still on the sub-account the exchange was asked about: a bot moved to another one meanwhile is not written to. */
const stillOnAccount = (target: Target) => ({
  _id: target.connectionId,
  'account.exchange': target.exchange,
  'account.network': target.network,
  'account.exchangeUid': target.exchangeUid,
});

/**
 * Stores a reading, in two writes that are each safe alone:
 * 1. the value, stamped with the time of the CLAIM (the request), never with the time the answer came - and only while the bot is still on the
 *    sub-account that was asked, and never over a reading that was taken later (a slow answer that arrives after a newer one is thrown away);
 * 2. the next due time, a day after the claim - but only while the lease the claim set still stands. An order that ended while the exchange was
 *    being asked has moved it (`markBalanceDue`), the number just stored may predate that order, and the bot stays due so it is read again.
 * If the second write fails the bot stays due and is read again; if the first one does, nothing is stored and the bot is read again.
 */
export const storeReading = async (
  target: Target,
  reading: { readonly asset: string; readonly free: string },
): Promise<void> => {
  await ConnectionModel.updateOne(
    {
      ...stillOnAccount(target),
      $or: [
        { 'account.balance.readAt': { $exists: false } },
        { 'account.balance.readAt': { $lt: target.claimedAt } },
      ],
    },
    {
      $set: {
        'account.balance': { asset: reading.asset, free: reading.free, readAt: target.claimedAt },
      },
      $unset: { 'account.balanceFailedAt': '' },
    },
  );
  await ConnectionModel.updateOne(
    { ...stillOnAccount(target), 'account.balanceDueAt': target.leaseUntil },
    {
      $set: {
        'account.balanceDueAt': new Date(target.claimedAt.getTime() + BALANCE_READ_EVERY_MS),
      },
    },
  );
};

/**
 * Records that a reading could not be made: the time of the failure (the last reading stays, and the numbers say a later try failed) - only
 * while this claim is still the bot's latest - and a new due time an hour on, on the same terms as `storeReading`, so an order that ended
 * meanwhile keeps the bot due at once.
 */
export const storeFailure = async (target: Target, failedAt: Date): Promise<void> => {
  // Only while this claim is still the bot's latest: a failure that arrives after a newer claim has begun must not call a newer reading old.
  await ConnectionModel.updateOne(
    { ...stillOnAccount(target), 'account.balanceClaimedAt': target.claimedAt },
    { $set: { 'account.balanceFailedAt': failedAt } },
  );
  await ConnectionModel.updateOne(
    { ...stillOnAccount(target), 'account.balanceDueAt': target.leaseUntil },
    { $set: { 'account.balanceDueAt': new Date(failedAt.getTime() + BALANCE_RETRY_AFTER_MS) } },
  );
};
