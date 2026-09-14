import { z } from 'zod';

/**
 * Exchanges the platform can execute on.
 * Adding one here is step 1; step 2 is an adapter under `apps/api/src/exchanges/`.
 */
export const exchangeIdSchema = z.enum(['binance', 'bybit']);
export type ExchangeId = z.infer<typeof exchangeIdSchema>;

/** Exchanges that are actually wired up and selectable by users today. */
export const SUPPORTED_EXCHANGES: readonly ExchangeId[] = ['binance'];

export const isSupportedExchange = (value: string): value is ExchangeId =>
  SUPPORTED_EXCHANGES.includes(value as ExchangeId);
