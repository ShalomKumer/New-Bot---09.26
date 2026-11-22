/** The largest alert body the webhook reads. A real alert is a few hundred bytes; the route has its own parser (see `alert-body.ts`). */
export const ALERT_BODY_LIMIT = '100kb';

/** Every webhook limit counts over this window. */
export const WEBHOOK_WINDOW_MS = 60_000;

/**
 * Accepted alerts per strategy per window. TradingView's four addresses are shared by every strategy and
 * many fire together at a candle's close, so the limit is per strategy, never per address.
 */
export const ALERTS_PER_KEY_PER_WINDOW = 30;

/** Refusals per address per window, for an address that is not TradingView's (which would lock real signals out). */
export const REFUSALS_PER_IP_PER_WINDOW = 60;

/** The one answer every refusal gets: nothing in it tells a caller which check failed. */
export const REFUSED_MESSAGE = 'The alert was refused';
export const REFUSED_CODE = 'WEBHOOK_REFUSED';
