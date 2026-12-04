import type { LastProposalView, ProposalView } from '@app/shared';
import type { RequestMeta } from '../auth/auth.types.js';
import type { LastProposalQuery, ListProposalsQuery } from './proposal.schemas.js';

/** What a person can do with the proposals of their own manual bots. Every method is scoped to the owner: another's proposal reads like a missing one. */
export interface ProposalService {
  /** The waiting proposals of the person, newest first, optionally of one bot. */
  list(userId: string, query: ListProposalsQuery): Promise<ProposalView[]>;
  /**
   * The last decision about one of the person's bots (a proposal that is no longer waiting, decided within the last day) with what became of
   * its order, or `null` when there is none. Another person's bot reads like a missing one.
   */
  last(userId: string, query: LastProposalQuery): Promise<LastProposalView | null>;
  /**
   * Approves a waiting proposal: ONE atomic claim, then the order is written for the worker to send. Nothing here calls the exchange, and
   * pressing it twice trades once. Refused when the proposal is not waiting (decided or closed), or its bot cannot trade it.
   */
  approve(id: string, userId: string, meta: RequestMeta): Promise<ProposalView>;
  /** Skips a waiting proposal: nothing is sent, and the bot waits for the next signal. */
  skip(id: string, userId: string, meta: RequestMeta): Promise<ProposalView>;
}
