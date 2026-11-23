import type { Types } from 'mongoose';
import { botAcceptsSignals, type ExchangeId } from '@app/shared';
import { BotModel, ConnectionModel, UserModel } from '../../../platform/db/models.js';

/** A bot that may trade a signal, with the part of its account an order records (never a key). */
export interface EligibleConnection {
  readonly connectionId: Types.ObjectId;
  readonly userId: Types.ObjectId;
  readonly exchange: ExchangeId;
  readonly exchangeUid: string;
  readonly accountLabel: string;
}

/** What the fan-out needs to know about the signal it works on. */
export interface FanOutSignal {
  readonly _id: Types.ObjectId;
  readonly botId: Types.ObjectId;
  readonly action: 'buy' | 'sell';
  readonly symbol: string;
  readonly receivedAt: Date;
}

/**
 * The bots that may trade a signal (docs/engine.md, "From a signal to an order"). Five checks, all of them ours to make here:
 * the strategy is `active`; the bot is `active`; its account is usable; its owner is `active` (neither suspended nor closing); and the
 * bot was made BEFORE the signal came (a deleted and restarted bot is a new one and never gets an older signal). A sixth, the bot's
 * mode: only `auto` is traded - a bot with no mode never is, and a manual bot's proposals come with the manual API.
 *
 * It does NOT ask whether the owner accepted the newest documents: the bot keeps trading and the site keeps asking (decided 2026-11-23).
 * It never calls the exchange.
 */
export const findEligibleConnections = async (
  signal: FanOutSignal,
): Promise<EligibleConnection[]> => {
  const strategy = await BotModel.findById(signal.botId).select('status').lean();
  if (strategy === null || !botAcceptsSignals(strategy.status)) return [];

  const connections = await ConnectionModel.find({
    botId: signal.botId,
    status: 'active',
    mode: 'auto',
    'account.isUsable': true,
    // Strictly before: a bot made at the very moment of the signal was not there for it.
    createdAt: { $lt: signal.receivedAt },
  })
    .select('userId account.exchange account.exchangeUid account.label')
    .lean();
  if (connections.length === 0) return [];

  const owners = await UserModel.find({
    _id: { $in: connections.map((connection) => connection.userId) },
    status: 'active',
  })
    .select('_id')
    .lean();
  const active = new Set(owners.map((owner) => owner._id.toString()));

  return connections
    .filter((connection) => active.has(connection.userId.toString()))
    .map((connection) => ({
      connectionId: connection._id,
      userId: connection.userId,
      exchange: connection.account.exchange,
      exchangeUid: connection.account.exchangeUid,
      accountLabel: connection.account.label,
    }));
};
