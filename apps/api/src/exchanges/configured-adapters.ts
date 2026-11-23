import type { Env } from '../platform/env.js';
import type { ExchangeAdapter } from './adapter.js';
import { createBinanceAdapter } from './binance/binance-adapter.js';

/**
 * The adapters this deployment has switched on. An exchange that is not listed here is refused
 * with 503 by everything that needs it, so a half-finished integration is never reachable.
 */
export const configuredExchangeAdapters = (env: Env): readonly ExchangeAdapter[] =>
  env.BINANCE_NETWORK === 'testnet' ? [createBinanceAdapter()] : [];
