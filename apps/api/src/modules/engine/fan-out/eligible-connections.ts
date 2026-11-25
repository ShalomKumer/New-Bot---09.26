import type { Types } from 'mongoose';
import { botAcceptsSignals, type ExchangeId, type ExchangeNetwork } from '@app/shared';
import { BotModel, ConnectionModel, UserModel } from '../../../platform/db/models.js';

/** A bot that may trade a signal, with the part of its account an order records (never a key). */
export interface EligibleConnection {
  readonly connectionId: Types.ObjectId;
  readonly userId: Types.ObjectId;
  readonly exchange: ExchangeId;
  /** The market the bot is on: the order and the proposal made for it name it, and the worker sends only to that market. */
  readonly network: ExchangeNetwork;
  readonly exchangeUid: string;
  readonly accountLabel: string;
  /** How the bot trades: an automatic bot gets an order, a manual bot a proposal. */
  readonly mode: 'auto' | 'manual';
}

/** What the fan-out needs to know about the signal it works on. */
export interface FanOutSignal {
  readonly _id: Types.ObjectId;
  readonly botId: Types.ObjectId;
  readonly action: 'buy' | 'sell';
  readonly symbol: string;
  /** The alert's price, a decimal string: a manual bot's proposal shows it. */
  readonly price: string;
  readonly receivedAt: Date;
  /** The worker that claimed it (a signal put back is put back by its holder only). */
  readonly lockedBy?: string | null | undefined;
}

/**
 * The bots that may trade a signal (docs/engine.md, "From a signal to an order"). Five checks, all of them ours to make here:
 * the strategy is `active`; the bot is `active`; its account is usable; its owner is `active` (neither suspended nor closing); and the
 * bot was made BEFORE the signal came (a deleted and restarted bot is a new one and never gets an older signal). A sixth, the bot's
 * mode: `auto` gets an order and `manual` a proposal - both NAMED, so a bot with no mode (or any other value) gets neither.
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
    mode: { $in: ['auto', 'manual'] },
    'account.isUsable': true,
    // Strictly before: a bot made at the very moment of the signal was not there for it.
    createdAt: { $lt: signal.receivedAt },
  })
    .select('userId mode account.exchange account.network account.exchangeUid account.label')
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
    .flatMap((connection) =>
      connection.mode === 'auto' || connection.mode === 'manual'
        ? [
            {
              connectionId: connection._id,
              userId: connection.userId,
              exchange: connection.account.exchange,
              network: connection.account.network,
              exchangeUid: connection.account.exchangeUid,
              accountLabel: connection.account.label,
              mode: connection.mode,
            },
          ]
        : [],
    );
};
