import {
  proposalPhaseOf,
  type ExchangeId,
  type ProposalState,
  type ProposalView,
} from '@app/shared';
import type { Proposal } from './proposal.model.js';

/** The row as the person sees it: a closed list of fields (`proposalViewSchema`), the phase said by the server's clock. */
export const toProposalView = (
  proposal: Proposal & { readonly _id: { toString(): string } },
  now: Date,
): ProposalView => ({
  id: proposal._id.toString(),
  connectionId: proposal.connectionId.toString(),
  side: proposal.side as ProposalView['side'],
  symbol: proposal.symbol,
  exchange: proposal.exchange as ExchangeId,
  price: proposal.price,
  state: proposal.state as ProposalState,
  phase: proposalPhaseOf({ state: proposal.state as ProposalState, warnAt: proposal.warnAt }, now),
  signalReceivedAt: proposal.signalReceivedAt.toISOString(),
  warnAt: proposal.warnAt.toISOString(),
  expiresAt: proposal.expiresAt.toISOString(),
  decidedAt: proposal.decidedAt?.toISOString() ?? null,
});
