import type { Types } from 'mongoose';
import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import { ConnectionModel } from '../../../platform/db/models.js';
import type { Market } from '../../exchange-health/exchange-health.js';
import { MONITOR_CHECKS_PER_MINUTE, MONITOR_CHECK_EVERY_MS } from '../engine.constants.js';

/** A bot taken for a check: where its account is, and nothing of its key. */
export interface DueAccount {
  readonly connectionId: Types.ObjectId;
  readonly exchange: ExchangeId;
  readonly network: ExchangeNetwork;
  readonly exchangeUid: string;
}

const MINUTE_MS = 60_000;

/**
 * Takes the bot whose check is longest overdue, among the bots that are running, on a market that answers - or none, when no bot is due or the
 * minute's budget is spent (a check is a signed read; the budget keeps the monitor from spending the exchange's weight that orders need).
 *
 * The claim is one atomic update that stamps `account.lastCheckedAt`, so two workers never check one bot; a bot that was never checked is due
 * at once (`$not: { $gt: ... }` also matches a missing field). The budget is counted from the stamps in the database, not from a counter in
 * the process, so a restart or a second worker cannot double it. A bot that is not `active`, or has no mode (it is never traded), is not
 * asked about: there is nothing to stop.
 */
export const claimDueAccount = async ({
  markets,
  now,
}: {
  markets: readonly Market[];
  now: Date;
}): Promise<DueAccount | null> => {
  if (markets.length === 0) return null;

  const taken = await ConnectionModel.countDocuments({
    // A stamp ahead of the clock (a clock that jumped and was set back) is not a check made in the last minute.
    'account.lastCheckedAt': { $gt: new Date(now.getTime() - MINUTE_MS), $lte: now },
  });
  if (taken >= MONITOR_CHECKS_PER_MINUTE) return null;

  const bot = await ConnectionModel.findOneAndUpdate(
    {
      status: 'active',
      mode: { $in: ['auto', 'manual'] },
      $or: markets.map((market) => ({
        'account.exchange': market.exchange,
        'account.network': market.network,
      })),
      'account.lastCheckedAt': { $not: { $gt: new Date(now.getTime() - MONITOR_CHECK_EVERY_MS) } },
    },
    { $set: { 'account.lastCheckedAt': now } },
    {
      sort: { 'account.lastCheckedAt': 1 },
      returnDocument: 'before',
      projection: { 'account.exchange': 1, 'account.network': 1, 'account.exchangeUid': 1 },
    },
  ).lean();
  if (bot === null) return null;

  return {
    connectionId: bot._id,
    exchange: bot.account.exchange as ExchangeId,
    network: bot.account.network as ExchangeNetwork,
    exchangeUid: bot.account.exchangeUid,
  };
};
