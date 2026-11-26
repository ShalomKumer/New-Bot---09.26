import type { HttpClient } from '../http.js';
import type { ExchangeStatusClient } from './contract.js';
import type { ExchangeOutageView } from './types.js';

/** What the exchange status client is built from. */
export interface ExchangeStatusClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with the other clients. */
  readonly http: HttpClient;
}

/** Builds the exchange status client: one read of the API. */
export const createExchangeStatusClient = ({
  http,
}: ExchangeStatusClientOptions): ExchangeStatusClient => ({
  outages: () =>
    http
      .request<{ outages: readonly ExchangeOutageView[] }>('/api/exchange-status', {
        method: 'GET',
      })
      .then((payload) => payload.outages),
});
