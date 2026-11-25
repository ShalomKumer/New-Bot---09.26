import type { HttpClient } from '../http.js';
import type { ProposalsClient } from './contract.js';
import type { LastProposalView, ProposalView } from './types.js';

/** What the proposals client is built from. */
export interface ProposalsClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with the other clients. */
  readonly http: HttpClient;
}

const BASE = '/api/proposals';

/** Builds the proposals client: each method is one call of the API, and gives back what the page needs. */
export const createProposalsClient = ({ http }: ProposalsClientOptions): ProposalsClient => ({
  listWaiting: (connectionId) =>
    http
      .request<{ proposals: readonly ProposalView[] }>(
        connectionId === undefined
          ? BASE
          : `${BASE}?connectionId=${encodeURIComponent(connectionId)}`,
        { method: 'GET' },
      )
      .then((payload) => payload.proposals),
  last: (connectionId) =>
    http
      .request<{ proposal: LastProposalView | null }>(
        `${BASE}/last?connectionId=${encodeURIComponent(connectionId)}`,
        { method: 'GET' },
      )
      .then((payload) => payload.proposal),
  approve: (id) =>
    http
      .request<{ proposal: ProposalView }>(`${BASE}/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        body: {},
      })
      .then((payload) => payload.proposal),
  skip: (id) =>
    http
      .request<{ proposal: ProposalView }>(`${BASE}/${encodeURIComponent(id)}/skip`, {
        method: 'POST',
        body: {},
      })
      .then((payload) => payload.proposal),
});
