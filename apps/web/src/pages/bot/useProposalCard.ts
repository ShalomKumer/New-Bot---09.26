import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import type { ProposalView } from '../../api/proposalsClient.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useProposalsClient } from '../../contexts/ProposalsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { APPROVAL_FAILED_PREFIX, SKIP_FAILED_PREFIX } from '../../lib/bots/proposalWords.js';

export type Decision = 'approve' | 'skip';

export interface UseProposalCardInput {
  readonly proposal: ProposalView;
  /** The decision was made and the API answered: the page reads what became of it. */
  readonly onDecided: (decision: Decision) => void;
  /** The proposal is not what the page showed (decided elsewhere, expired, its bot cannot trade it): the page reads it again. */
  readonly onStale: () => void;
}

/** The refusals that say "this is no longer how it was": the card is reread, and the words stay for whoever is reading them. */
const STALE_CODES: ReadonlySet<string> = new Set([
  'PROPOSAL_NOT_WAITING',
  'PROPOSAL_EXPIRED',
  'PROPOSAL_NOT_TRADABLE',
]);

/**
 * The two decisions of a proposal. Pressed twice - even twice in one tick, before a render could show the first as sending - it is ONE
 * request: a ref guards it, not only the state. A refusal is said in words chosen from its code, in an alert beside the buttons, with the
 * focus back on the button that was pressed (the proposal still waits unless the API said otherwise). Nothing here calls the exchange.
 */
export const useProposalCard = ({ proposal, onDecided, onStale }: UseProposalCardInput) => {
  const client = useProposalsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const announce = useAnnounce();
  const [sending, setSending] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const approveButton = useRef<HTMLButtonElement>(null);
  const skipButton = useRef<HTMLButtonElement>(null);
  const [refused, setRefused] = useState<{ readonly of: Decision; readonly count: number } | null>(
    null,
  );

  // The focus goes back to the button that was pressed once the alert is on the page.
  useEffect(() => {
    if (refused === null) return;
    (refused.of === 'approve' ? approveButton : skipButton).current?.focus();
  }, [refused]);

  const decide = async (decision: Decision) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(decision);
    setError(null);
    try {
      if (decision === 'approve') await client.approve(proposal.id);
      else await client.skip(proposal.id);
      onDecided(decision);
    } catch (failure) {
      if (!redirectOnUnverified(failure)) {
        const words = `${decision === 'approve' ? APPROVAL_FAILED_PREFIX : SKIP_FAILED_PREFIX}${describeError(failure)}`;
        setError(words);
        setRefused((current) => ({ of: decision, count: (current?.count ?? 0) + 1 }));
        if (failure instanceof ApiError && STALE_CODES.has(failure.code)) {
          // The card may be gone in a moment: a screen reader hears the words once more from the announcer.
          announce(words);
          onStale();
        }
      }
    } finally {
      inFlight.current = false;
      setSending(null);
    }
  };

  return {
    sending,
    error,
    approveButton,
    skipButton,
    approve: () => decide('approve'),
    skip: () => decide('skip'),
  };
};
