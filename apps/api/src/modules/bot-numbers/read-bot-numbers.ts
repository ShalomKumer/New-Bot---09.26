import type { Types } from 'mongoose';
import type { BotNumbers, ExchangeNetwork } from '@app/shared';
import { OrderModel } from '../../platform/db/models.js';
import { isSet } from '../../platform/is-set.js';
import { createLedger } from './ledger.js';
import { countTrades } from './trade-counts.js';

/** The bot the numbers are of: its id and where it trades NOW. Nothing of its key is ever read. */
export interface BotRef {
  readonly id: Types.ObjectId;
  readonly network: ExchangeNetwork;
  readonly accountExchangeUid: string;
}

/**
 * The numbers of one bot (docs/engine.md, ADR-12): its orders on its present network, counted, and the confirmed ones replayed through the
 * ledger in the order of the signals - `signalReceivedAt`, then `_id`, never when an order was made or finished (a manual bot's order is made
 * late and must not overtake the buy it follows). The orders are read one by one in that order from the index made for it, and only the
 * fields the ledger needs: nothing of the exchange's reply, the error text or the client id is selected.
 */
export const readBotNumbers = async (bot: BotRef): Promise<BotNumbers> => {
  const ledger = createLedger();
  // A confirmed order from before the coins were written on the order cannot be used: it is counted as left out, never guessed from the symbol.
  let withoutCoins = 0;

  const cursor = OrderModel.find({
    connectionId: bot.id,
    network: bot.network,
    status: { $in: ['filled', 'partially_filled'] },
  })
    .sort({ signalReceivedAt: 1, _id: 1 })
    .select(
      'side status network accountExchangeUid symbol baseAsset quoteAsset executedQuantity executedQuoteQuantity commissions.asset commissions.amount',
    )
    .lean()
    .cursor();

  for await (const order of cursor) {
    const { baseAsset, quoteAsset, executedQuantity, executedQuoteQuantity } = order;
    if (
      !isSet(baseAsset) ||
      !isSet(quoteAsset) ||
      !isSet(executedQuantity) ||
      !isSet(executedQuoteQuantity) ||
      (order.status !== 'filled' && order.status !== 'partially_filled')
    ) {
      withoutCoins += 1;
      continue;
    }
    ledger.add({
      side: order.side,
      status: order.status,
      network: order.network,
      accountExchangeUid: order.accountExchangeUid,
      symbol: order.symbol,
      baseAsset,
      quoteAsset,
      executedQuantity,
      executedQuoteQuantity,
      commissions: order.commissions ?? [],
    });
  }

  const trades = await countTrades(bot.id, bot.network);
  const summary = ledger.summary({
    network: bot.network,
    accountExchangeUid: bot.accountExchangeUid,
  });
  return {
    network: bot.network,
    trades,
    results: summary.results,
    openPositions: summary.openPositions,
    beyondRecorded: summary.beyondRecorded,
    commissionsLeftOut: summary.commissionsLeftOut,
    ordersLeftOut: summary.ordersLeftOut + withoutCoins,
  };
};
