import type { ProposalView } from '@app/shared';
import type { RequestMeta } from '../auth/auth.types.js';
import type { ListProposalsQuery } from './proposal.schemas.js';

/** What a person can do with the proposals of their own manual bots. Every method is scoped to the owner: another's proposal reads like a missing one. */
export interface ProposalService {
  /** The waiting proposals of the person, newest first, optionally of one bot. */
  list(userId: string, query: ListProposalsQuery): Promise<ProposalView[]>;
  /**
   * Approves a waiting proposal: ONE atomic claim, then the order is written for the worker to send. Nothing here calls the exchange, and
   * pressing it twice trades once. Refused when the proposal is not waiting, has expired, or its bot cannot trade it.
   */
  approve(id: string, userId: string, meta: RequestMeta): Promise<ProposalView>;
  /** Skips a waiting proposal: nothing is sent, and the bot waits for the next signal. */
  skip(id: string, userId: string, meta: RequestMeta): Promise<ProposalView>;
}
