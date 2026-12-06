import type { Types } from 'mongoose';
import type {
  BotTradeRow,
  ExchangeNetwork,
  FailureKind,
  OrderSide,
  OrderSkipReason,
  OrderStatus,
} from '@app/shared';

/** The fields of an order the list reads, as a lean read returns them: an absent field is `undefined`, never a value. */
export interface StoredTrade {
  readonly _id: Types.ObjectId;
  readonly side: OrderSide;
  readonly status: OrderStatus;
  readonly symbol: string;
  readonly signalReceivedAt: Date;
  readonly completedAt?: Date | null;
  readonly baseAsset?: string | null;
  readonly quoteAsset?: string | null;
  readonly executedQuantity?: string | null;
  readonly executedQuoteQuantity?: string | null;
  readonly averagePrice?: string | null;
  readonly failureKind?: FailureKind | null;
  readonly skipReason?: OrderSkipReason | null;
  readonly accountExchangeUid: string;
  readonly accountLabel: string;
  readonly network: ExchangeNetwork;
}

/** The inclusion list of a read of the orders: a field added to the model later is never read, let alone answered. */
export const TRADE_FIELDS = {
  side: 1,
  status: 1,
  symbol: 1,
  signalReceivedAt: 1,
  completedAt: 1,
  baseAsset: 1,
  quoteAsset: 1,
  executedQuantity: 1,
  executedQuoteQuantity: 1,
  averagePrice: 1,
  failureKind: 1,
  skipReason: 1,
  accountExchangeUid: 1,
  accountLabel: 1,
  network: 1,
} as const;

/** The two states in which an order traded, so the only ones whose figures are shown (a closed-with-nothing order stores a quantity of "0"). */
const TRADED: readonly OrderStatus[] = ['filled', 'partially_filled'];

/**
 * One order as the API answers it: named fields only - never the exchange's reply or its text, our id of the order or the exchange's, the
 * id of the sub-account, the commissions, the counters or the worker's marks. The figures are the exchange's own strings, and `null` for an
 * order that did not trade. `current` is the sub-account and the market the bot is on now: an order made for another sub-account says so by its label, and one made on the other market says which.
 */
export const rowOf = (
  order: StoredTrade,
  current: { readonly accountUid: string; readonly network: ExchangeNetwork },
): BotTradeRow => {
  const traded = TRADED.includes(order.status);
  return {
    id: order._id.toHexString(),
    side: order.side,
    status: order.status,
    symbol: order.symbol,
    signalAt: order.signalReceivedAt.toISOString(),
    completedAt: order.completedAt?.toISOString() ?? null,
    baseAsset: order.baseAsset ?? null,
    quoteAsset: order.quoteAsset ?? null,
    quantity: traded ? (order.executedQuantity ?? null) : null,
    total: traded ? (order.executedQuoteQuantity ?? null) : null,
    averagePrice: traded ? (order.averagePrice ?? null) : null,
    failureKind: order.failureKind ?? null,
    skipReason: order.skipReason ?? null,
    otherAccountLabel: order.accountExchangeUid === current.accountUid ? null : order.accountLabel,
    otherNetwork: order.network === current.network ? null : order.network,
  };
};
