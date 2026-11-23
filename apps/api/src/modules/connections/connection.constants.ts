/** The one message every "no such connection" answer carries. */
export const NOT_FOUND_MESSAGE = 'Connection not found';

/** The fields of a bot that a connection's view may name (see `ConnectionBotSummary`). */
export const BOT_SUMMARY_FIELDS = 'name symbol timeframe status supportedExchanges';

/**
 * The mode a bot starts in when the request names none. MANUAL, so nothing trades without the owner until the start page asks for the
 * choice and makes it required (`feature/web-manual-mode`, docs/engine.md decision 6). A test marks it: it goes with that branch.
 */
export const DEFAULT_MODE_WHEN_NOT_CHOSEN = 'manual' as const;
