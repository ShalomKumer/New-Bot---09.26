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
 * Why an order waits for its owner, as a closed list (docs/engine.md, ADR-7 and ADR-10): the four that come from an exchange that did not answer,
 * and `key_rejected`, the exchange refusing the bot's key (the bot was stopped for it, and the order was never sent).
 */
export const HELD_ORDER_REASONS = [
  'too_old',
  'owner_decides',
  'exchange_failures',
  'unwatched',
  'key_rejected',
] as const;
export const heldReasonSchema = z.enum(HELD_ORDER_REASONS);
export type HeldReason = z.infer<typeof heldReasonSchema>;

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
    /**
     * Why it waits. The page tells two cases apart - the key (`key_rejected`) and the exchange not answering (every other value) - so a row held
     * before the reason was stored is given `exchange_failures`, which is what the page says for all four of them.
     */
    reason: heldReasonSchema,
  })
  .strict();
export type HeldOrderView = z.infer<typeof heldOrderViewSchema>;
