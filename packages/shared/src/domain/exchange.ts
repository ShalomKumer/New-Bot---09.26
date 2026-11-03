import { z } from 'zod';

/**
 * Exchanges the platform can execute on.
 * Adding one here is step 1; step 2 is an adapter under `apps/api/src/exchanges/`.
 */
export const exchangeIdSchema = z.enum(['binance', 'bybit']);
export type ExchangeId = z.infer<typeof exchangeIdSchema>;

/**
 * What each exchange is called on the site. A `Record` over `ExchangeId`, so adding an exchange
 * to the enum does not compile until it has a name - the pages read this, never their own list.
 */
export const EXCHANGE_NAMES: Readonly<Record<ExchangeId, string>> = {
  binance: 'Binance',
  bybit: 'Bybit',
};

/** Exchanges that are actually wired up and selectable by users today. */
export const SUPPORTED_EXCHANGES: readonly ExchangeId[] = ['binance'];

/** Narrows a string to an exchange that is wired up today (not merely one the enum knows). */
export const isSupportedExchange = (value: string): value is ExchangeId =>
  SUPPORTED_EXCHANGES.includes(value as ExchangeId);
