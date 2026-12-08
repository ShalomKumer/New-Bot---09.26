import type { BotStatus, ExchangeId } from '@app/shared';

/** The webhook secret is this many random bytes, shown to the admin once. */
export const WEBHOOK_SECRET_BYTES = 32;
/** The one message every "no such strategy" answer carries. */
export const NOT_FOUND_MESSAGE = 'Bot not found';
/** The exchanges of a strategy that names none: the model's default, and what its pair is checked on. */
export const DEFAULT_EXCHANGES: readonly ExchangeId[] = ['binance'];

/**
 * Bots a user may browse: only an active one. A draft is unfinished, a paused or
 * retired one is switched off - users who already run it learn that from their
 * own connection (see `ConnectionBotSummary`), not from the catalog.
 */
export const CATALOG_STATUSES: readonly BotStatus[] = ['active'];
