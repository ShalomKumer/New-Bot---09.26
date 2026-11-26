import { z } from 'zod';
import { exchangeIdSchema, exchangeNetworkSchema } from './exchange.js';
import { orderSideSchema } from './order.js';

/**
 * Where an exchange that failed a whole series of tries stands (docs/engine.md, ADR-7): `down` has not answered since and is checked from
 * time to time; `recovering` answered again, and the orders that waited are being dealt with before anything new goes out. In both, approving
 * a proposal and renewing an order are refused. A market that answers, or that is still trying, is not an outage.
 */
export const exchangeOutageStateSchema = z.enum(['down', 'recovering']);
export type ExchangeOutageState = z.infer<typeof exchangeOutageStateSchema>;

/**
 * What is known of an order of the person's that waits for its exchange: `not_sent` was never sent (or the exchange proved it has none);
 * `unknown` was sent and its answer never came - it is asked about when the exchange answers, and is never said to be unsent.
 */
export const outageOrderDeliverySchema = z.enum(['not_sent', 'unknown']);
export type OutageOrderDelivery = z.infer<typeof outageOrderDeliverySchema>;

/** An order that waits for its exchange, as its owner sees it: an allowlist, with no amount, no exchange id and no text of the exchange. */
export const outageOrderViewSchema = z
  .object({
    /** The bot it is for. */
    connectionId: z.string(),
    side: orderSideSchema,
    symbol: z.string(),
    /** When the alert came (ISO). */
    signalReceivedAt: z.string(),
    delivery: outageOrderDeliverySchema,
  })
  .strict();
export type OutageOrderView = z.infer<typeof outageOrderViewSchema>;

/**
 * An exchange the person has a bot on that is not working, as they see it: an allowlist. Nothing of the series itself (its tries, its next
 * check) is told, and nothing about anybody else's bots or orders.
 */
export const exchangeOutageViewSchema = z
  .object({
    exchange: exchangeIdSchema,
    network: exchangeNetworkSchema,
    state: exchangeOutageStateSchema,
    /** Since when the exchange has not answered: the first failure of the series (ISO). */
    since: z.string(),
    /** The person's own bots on this exchange and network: the page has no other way to know which of them it touches. */
    connectionIds: z.array(z.string()),
    /** The person's own orders that wait for it, the newest alert first. */
    orders: z.array(outageOrderViewSchema),
  })
  .strict();
export type ExchangeOutageView = z.infer<typeof exchangeOutageViewSchema>;
