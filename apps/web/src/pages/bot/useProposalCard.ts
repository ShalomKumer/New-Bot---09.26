import { ApiError } from '../../api/http.js';
import type { ProposalView } from '../../api/proposalsClient.js';
import { useProposalsClient } from '../../contexts/ProposalsClientContext.js';
import { APPROVAL_FAILED_PREFIX, SKIP_FAILED_PREFIX } from '../../lib/bots/proposalWords.js';
import { useCardDecision } from './useCardDecision.js';

export type Decision = 'approve' | 'skip';

export interface UseProposalCardInput {
  readonly proposal: ProposalView;
  /** The decision was made and the API answered: the page reads what became of it. */
  readonly onDecided: (decision: Decision) => void;
  /** The proposal is not what the page showed (decided elsewhere, expired, its bot cannot trade it): the page reads it again. */
  readonly onStale: (words: string) => void;
  /** The API said the exchange is not answering: the page reads which exchange is not working. */
  readonly onExchangeSilent: () => void;
}

/** The refusals that say "this is no longer how it was": the card is reread, and the words stay for whoever is reading them. */
const STALE_CODES: ReadonlySet<string> = new Set([
  'PROPOSAL_NOT_WAITING',
  'PROPOSAL_EXPIRED',
  'PROPOSAL_NOT_TRADABLE',
]);

/** The two decisions of a proposal: approve (the filled button) and skip. How they are sent and refused is `useCardDecision`. */
export const useProposalCard = ({
  proposal,
  onDecided,
  onStale,
  onExchangeSilent,
}: UseProposalCardInput) => {
  const client = useProposalsClient();
  const card = useCardDecision<Decision>({
    primary: 'approve',
    send: (decision) =>
      decision === 'approve' ? client.approve(proposal.id) : client.skip(proposal.id),
    failedPrefix: { approve: APPROVAL_FAILED_PREFIX, skip: SKIP_FAILED_PREFIX },
    isStale: (failure) => failure instanceof ApiError && STALE_CODES.has(failure.code),
    onDecided,
    onStale,
    onRefused: (failure) => {
      if (failure instanceof ApiError && failure.code === 'EXCHANGE_NOT_ANSWERING') {
        onExchangeSilent();
      }
    },
  });

  return {
    sending: card.sending,
    error: card.error,
    approveButton: card.primaryButton,
    skipButton: card.secondaryButton,
    approve: () => card.decide('approve'),
    skip: () => card.decide('skip'),
  };
};
