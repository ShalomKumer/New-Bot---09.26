import type { ExchangeOutageView } from './types.js';

/** Everything the app asks of the API about the exchanges the person's bots stand on (`/api/exchange-status`). */
export interface ExchangeStatusClient {
  /** The exchanges of the person's own bots that are not working now; empty while all of them work. */
  outages(): Promise<readonly ExchangeOutageView[]>;
}
