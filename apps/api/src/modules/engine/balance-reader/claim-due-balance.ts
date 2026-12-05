import type { Types } from 'mongoose';
import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import { ConnectionModel } from '../../../platform/db/models.js';
import type { Market } from '../../exchange-health/exchange-health.js';
import { BALANCE_CLAIM_LEASE_MS, BALANCE_READS_PER_MINUTE } from '../engine.constants.js';

/** A bot taken for a reading: where its account is and which strategy it runs, and nothing of its key. */
export interface DueBalance {
  readonly connectionId: Types.ObjectId;
  /** The strategy, whose symbol says which coin the bot buys with. */
  readonly strategyId: Types.ObjectId;
  readonly exchange: ExchangeId;
  readonly network: ExchangeNetwork;
  readonly exchangeUid: string;
  /** The moment of the claim: the reading is stamped with it, never with the moment the answer came. */
  readonly claimedAt: Date;
  /** The due time the claim set. The write moves the due time on only while this is still what stands (an order that ended has moved it). */
  readonly leaseUntil: Date;
}

const MINUTE_MS = 60_000;

/**
 * Takes the running bot whose reading is longest due, among the bots on a market that answers - or none, when no bot is due or the minute's
 * budget is spent (a reading is a signed read of the account; the budget keeps the reader from spending the weight that orders need).
 *
 * The claim is one atomic update that moves the bot's due time ahead by a lease and stamps `balanceClaimedAt`, so two workers never read one bot,
 * and a worker that dies leaves the bot due again when the lease ends. A bot that was never read is due at once (`$not: { $gt: now }` also matches
 * a missing field). The budget is counted from the stamps in the database, not from a counter in the process, so a restart or a second worker
 * cannot double it. A bot that is not `active` - paused by its owner or by a rejected key - or has no mode is not read: its key is the very
 * thing that may be refused, and nothing it would show is live (docs/engine.md, ADR-13).
 */
export const claimDueBalance = async ({
  markets,
  now,
}: {
  markets: readonly Market[];
  now: Date;
}): Promise<DueBalance | null> => {
  if (markets.length === 0) return null;
  const taken = await ConnectionModel.countDocuments({
    // A stamp ahead of the clock (a clock that jumped and was set back) is not a reading taken in the last minute.
    'account.balanceClaimedAt': { $gt: new Date(now.getTime() - MINUTE_MS), $lte: now },
  });
  if (taken >= BALANCE_READS_PER_MINUTE) return null;

  const leaseUntil = new Date(now.getTime() + BALANCE_CLAIM_LEASE_MS);
  const bot = await ConnectionModel.findOneAndUpdate(
    {
      status: 'active',
      mode: { $in: ['auto', 'manual'] },
      $or: markets.map((market) => ({
        'account.exchange': market.exchange,
        'account.network': market.network,
      })),
      'account.balanceDueAt': { $not: { $gt: now } },
    },
    { $set: { 'account.balanceClaimedAt': now, 'account.balanceDueAt': leaseUntil } },
    {
      sort: { 'account.balanceDueAt': 1 },
      returnDocument: 'before',
      projection: {
        botId: 1,
        'account.exchange': 1,
        'account.network': 1,
        'account.exchangeUid': 1,
      },
    },
  ).lean();
  if (bot === null) return null;
  return {
    connectionId: bot._id,
    strategyId: bot.botId,
    exchange: bot.account.exchange as ExchangeId,
    network: bot.account.network as ExchangeNetwork,
    exchangeUid: bot.account.exchangeUid,
    claimedAt: now,
    leaseUntil,
  };
};
