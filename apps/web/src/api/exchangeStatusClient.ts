/**
 * The entry of the exchange status client: its types are in `exchange-status/types.ts`, the contract in `exchange-status/contract.ts` and the
 * client itself in `exchange-status/createExchangeStatusClient.ts`. This file only re-exports them.
 */
export type { ExchangeOutageView, OutageOrderView } from './exchange-status/types.js';
export type { ExchangeStatusClient } from './exchange-status/contract.js';
export { createExchangeStatusClient } from './exchange-status/createExchangeStatusClient.js';
export type { ExchangeStatusClientOptions } from './exchange-status/createExchangeStatusClient.js';
