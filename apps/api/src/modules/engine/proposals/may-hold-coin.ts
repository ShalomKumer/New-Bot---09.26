import type { Types } from 'mongoose';
import type { ExchangeId, ExchangeNetwork, OrderStatus } from '@app/shared';
import { OrderModel } from '../../../platform/db/models.js';

/**
 * The states of an order that REACHED the exchange, or may have: only these say anything about what the sub-account holds. An order that was
 * never sent (`pending`, `held`), one the exchange refused (`rejected`, `failed`) and one that was skipped traded nothing. A `held` order in
 * particular never traded: ADR-7 lets only a `pending` order become held, and ADR-10's key refusal proves that no order exists.
 */
const REACHED_THE_EXCHANGE: readonly OrderStatus[] = [
  'filled',
  'partially_filled',
  'unconfirmed',
  'submitted',
];

/** The bot and the market its account is on: orders of another account of the same bot say nothing about this one. */
export interface BotAccount {
  readonly connectionId: Types.ObjectId;
  readonly exchange: ExchangeId;
  readonly network: ExchangeNetwork;
  readonly exchangeUid: string;
}

/**
 * Whether a manual bot MAY still hold the coin of a symbol, read from its OWN orders and never from the exchange (docs/engine.md, ADR-11): the
 * newest order that reached the exchange - on the bot's present account, for this symbol, from a signal no later than `before` - is a buy, or a
 * sell that did not finish selling (partly filled, sent with no answer, or never confirmed). No such order, or a sell that was filled in full,
 * means the bot holds nothing that it bought.
 *
 * It answers "may", and in doubt it says yes: a sell shown to a bot that holds nothing trades nothing, but a sell hidden from a bot that holds
 * the coin leaves the position open. Two things it cannot see, and says no to: coin the person put in the sub-account themselves, and what a
 * sell left behind when it was cut to the exchange's maximum for one order.
 */
export const botMayHoldCoin = async ({
  bot,
  symbol,
  before,
}: {
  bot: BotAccount;
  symbol: string;
  before: Date;
}): Promise<boolean> => {
  const newest = await OrderModel.findOne({
    connectionId: bot.connectionId,
    exchange: bot.exchange,
    network: bot.network,
    accountExchangeUid: bot.exchangeUid,
    symbol,
    status: { $in: REACHED_THE_EXCHANGE },
    signalReceivedAt: { $lte: before },
  })
    .sort({ signalReceivedAt: -1, _id: -1 })
    .select('side status')
    .lean();
  if (newest === null) return false;
  return newest.side === 'buy' || newest.status !== 'filled';
};
