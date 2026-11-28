import type {
  ExchangeId,
  ExchangeNetwork,
  ExchangeOutageView,
  OrderSide,
  OutageOrderView,
} from '@app/shared';
import type { Order } from '../orders/order.model.js';
import type { HealthRow } from './exchange-health.js';

/** An order that waits for its exchange, as its owner sees it: only these fields leave (`outageOrderViewSchema`). */
export const toOutageOrderView = (order: Order): OutageOrderView => ({
  connectionId: order.connectionId.toString(),
  side: order.side as OrderSide,
  symbol: order.symbol,
  signalReceivedAt: order.signalReceivedAt.toISOString(),
  // Sent and unanswered: it may be on the exchange, so it is never said to be unsent.
  delivery: order.status === 'submitted' ? 'unknown' : 'not_sent',
});

/**
 * One outage as one person sees it (`exchangeOutageViewSchema`). Only a row of a series that reached `down` is passed in, so it has
 * `downSince`; the beginning is the first failure of the series, which is when the exchange stopped answering.
 */
export const toOutageView = ({
  row,
  connectionIds,
  orders,
}: {
  row: HealthRow;
  connectionIds: readonly string[];
  orders: readonly Order[];
}): ExchangeOutageView => ({
  exchange: row.exchange as ExchangeId,
  network: row.network as ExchangeNetwork,
  state: row.state === 'recovering' ? 'recovering' : 'down',
  since: (row.startedAt ?? row.downSince)!.toISOString(),
  connectionIds: [...connectionIds],
  orders: orders.map(toOutageOrderView),
});
