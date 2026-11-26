import type { HttpClient } from '../http.js';
import type { HeldOrdersClient } from './contract.js';
import type { HeldOrderView } from './types.js';

/** What the held orders client is built from. */
export interface HeldOrdersClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with the other clients. */
  readonly http: HttpClient;
}

const BASE = '/api/held-orders';

/** Builds the held orders client: each method is one call of the API, and gives back what the page needs. */
export const createHeldOrdersClient = ({ http }: HeldOrdersClientOptions): HeldOrdersClient => {
  /** A decision about one order: a POST that carries nothing, answered with no body. */
  const decide = async (id: string, decision: 'resume' | 'dismiss'): Promise<void> => {
    await http.request<undefined>(`${BASE}/${encodeURIComponent(id)}/${decision}`, {
      method: 'POST',
      body: {},
    });
  };

  return {
    list: () =>
      http
        .request<{ orders: readonly HeldOrderView[] }>(BASE, { method: 'GET' })
        .then((payload) => payload.orders),
    resume: (id) => decide(id, 'resume'),
    dismiss: (id) => decide(id, 'dismiss'),
  };
};
