import type { ExchangeNetwork } from '@app/shared';

/**
 * The two hosts Binance is reached at, one per network, and NOTHING else. Deliberately a closed map of constants and never an option or a
 * variable: a mistyped setting must not be able to send an API key and its signature to some other host. The real exchange's host serves
 * both `/api` and `/sapi` (the key's own restrictions are a `/sapi` call); the testnet has no `/sapi` at all.
 */
export const BINANCE_BASE_URLS: Readonly<Record<ExchangeNetwork, string>> = {
  testnet: 'https://testnet.binance.vision',
  mainnet: 'https://api.binance.com',
};
