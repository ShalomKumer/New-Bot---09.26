import { z } from 'zod';

/**
 * Exchanges the platform can execute on.
 * Adding one here is step 1; step 2 is an adapter under `apps/api/src/exchanges/`.
 */
export const exchangeIdSchema = z.enum(['binance', 'bybit']);
export type ExchangeId = z.infer<typeof exchangeIdSchema>;

/**
 * Which of an exchange's two markets a bot, an order or a proposal belongs to: the play-money testnet or the real exchange. One site holds
 * both (docs/engine.md, "Decided with the user (2026-11-25, the plan of `feature/exchange-mainnet`)"), so the identity of a sub-account is
 * the exchange, the network and the exchange's own id: a testnet account and a real one can share a number and are never the same account.
 */
export const exchangeNetworkSchema = z.enum(['testnet', 'mainnet']);
export type ExchangeNetwork = z.infer<typeof exchangeNetworkSchema>;

/** The network of everything that does not name one: play money. Starting a bot on the real exchange is always something a person asked for. */
export const DEFAULT_EXCHANGE_NETWORK: ExchangeNetwork = 'testnet';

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
