import type { Env } from '../platform/env.js';
import type { ExchangeKeyVerifier } from './adapter.js';
import { createBinanceAdapter } from './binance/binance-adapter.js';

/**
 * The adapters this deployment has switched on. An exchange that is not listed here is refused
 * with 503 by everything that needs it, so a half-finished integration is never reachable.
 */
export const configuredExchangeAdapters = (env: Env): readonly ExchangeKeyVerifier[] =>
  env.BINANCE_NETWORK === 'testnet' ? [createBinanceAdapter()] : [];
