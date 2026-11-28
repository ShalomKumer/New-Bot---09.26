import type { HeldOrderView } from './types.js';

/** Everything the app asks of the API about the person's orders that wait for their decision (`/api/held-orders`). */
export interface HeldOrdersClient {
  /** The person's own orders that wait for them, the newest alert first. */
  list(): Promise<readonly HeldOrderView[]>;
  /** Renews one: it goes back to the queue and the worker sends it. Nothing is sent to the exchange from here. */
  resume(id: string): Promise<void>;
  /** Gives one up: nothing is sent for it. */
  dismiss(id: string): Promise<void>;
}
