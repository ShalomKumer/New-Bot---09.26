/**
 * The entry of the held orders client: its type is in `held-orders/types.ts`, the contract in `held-orders/contract.ts` and the client itself
 * in `held-orders/createHeldOrdersClient.ts`. This file only re-exports them, so the pages and the tests keep one import path.
 */
export type { HeldOrderView } from './held-orders/types.js';
export type { HeldOrdersClient } from './held-orders/contract.js';
export { createHeldOrdersClient } from './held-orders/createHeldOrdersClient.js';
export type { HeldOrdersClientOptions } from './held-orders/createHeldOrdersClient.js';
