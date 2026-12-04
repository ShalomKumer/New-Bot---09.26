import type { ExchangeId, ExchangeNetwork, HeldOrderView, OrderSide } from '@app/shared';
import type { Order } from '../order.model.js';

/** The row as the person sees it: a closed list of fields (`heldOrderViewSchema`). */
export const toHeldOrderView = (
  order: Order & { readonly _id: { toString(): string } },
): HeldOrderView => ({
  id: order._id.toString(),
  connectionId: order.connectionId.toString(),
  side: order.side as OrderSide,
  symbol: order.symbol,
  exchange: order.exchange as ExchangeId,
  network: order.network as ExchangeNetwork,
  signalReceivedAt: order.signalReceivedAt.toISOString(),
  // A held order has it: it is written in the same update as the state.
  heldAt: (order.heldAt ?? order.signalReceivedAt).toISOString(),
  // A row held before the reason was stored is the exchange not answering: the words the page used then.
  reason: order.heldReason ?? 'exchange_failures',
});
