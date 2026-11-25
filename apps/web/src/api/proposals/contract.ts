import type { LastProposalView, ProposalView } from './types.js';

/** Everything the app asks of the API about the proposals of the person's own manual bots (`/api/proposals`). */
export interface ProposalsClient {
  /** The person's waiting proposals, newest first; of one bot when its id is given. A bot has at most one. */
  listWaiting(connectionId?: string): Promise<readonly ProposalView[]>;
  /** The last decision about a bot within a day, with what became of its order, or `null` when there is none. */
  last(connectionId: string): Promise<LastProposalView | null>;
  /** Approves a waiting proposal: one decision, and the order is written for the worker. Nothing is sent to the exchange from here. */
  approve(id: string): Promise<ProposalView>;
  /** Skips a waiting proposal: nothing is sent. */
  skip(id: string): Promise<ProposalView>;
}
