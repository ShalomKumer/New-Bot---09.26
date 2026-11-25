import type { Env } from '../platform/env.js';
import type { ExchangeAdapter } from './adapter.js';
import { createBinanceAdapter } from './binance/binance-adapter.js';

/**
 * The adapters this deployment has switched on, one for each market of an exchange. An exchange that is not listed here is refused
 * with 503 by everything that needs it, so a half-finished integration is never reachable. The real market's adapter exists only when
 * `BINANCE_MAINNET` says so (production only, by the environment's own rules); WHO may use it is the owner gate, not this list.
 */
export const configuredExchangeAdapters = (env: Env): readonly ExchangeAdapter[] => [
  ...(env.BINANCE_NETWORK === 'testnet' ? [createBinanceAdapter({ network: 'testnet' })] : []),
  ...(env.BINANCE_MAINNET ? [createBinanceAdapter({ network: 'mainnet' })] : []),
];
