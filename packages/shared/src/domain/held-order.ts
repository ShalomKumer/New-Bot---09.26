import { z } from 'zod';
import { exchangeIdSchema, exchangeNetworkSchema } from './exchange.js';
import { orderSideSchema } from './order.js';

/**
 * How long after the ALERT an automatic bot's action may still run by itself once an exchange that did not answer answers again (the user's rule of
 * 2026-11-25: counted from the alert of TradingView, in every case). From this age on it waits for its owner. It applies only after the exchange
 * failed the whole series of tries (docs/engine.md, ADR-7).
 */
export const OUTAGE_RUN_BY_ITSELF_WITHIN_MS = 24 * 60 * 60 * 1000;

/**
 * An order that waits for its owner, as the person sees it: an allowlist. There is no amount (an order is always the whole balance, read when it
 * is sent), no exchange id and no text of the exchange.
 */
export const heldOrderViewSchema = z
  .object({
    id: z.string(),
    /** The bot it is for. */
    connectionId: z.string(),
    side: orderSideSchema,
    symbol: z.string(),
    exchange: exchangeIdSchema,
    network: exchangeNetworkSchema,
    /** When the alert came (ISO). */
    signalReceivedAt: z.string(),
    /** Since when it waits for its owner (ISO). */
    heldAt: z.string(),
  })
  .strict();
export type HeldOrderView = z.infer<typeof heldOrderViewSchema>;
