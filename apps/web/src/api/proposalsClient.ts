/**
 * The entry of the proposals client: its types are in `proposals/types.ts`, the contract in `proposals/contract.ts` and the client itself in
 * `proposals/createProposalsClient.ts`. This file only re-exports them, so the pages and the tests keep one import path.
 */
export type { LastProposalView, ProposalOrderView, ProposalView } from './proposals/types.js';
export type { ProposalsClient } from './proposals/contract.js';
export { createProposalsClient } from './proposals/createProposalsClient.js';
export type { ProposalsClientOptions } from './proposals/createProposalsClient.js';
