import { useId } from 'react';
import type { ProposalView } from '../../api/proposalsClient.js';
import { AlertTriangleIcon } from '../../dna/icons/icons.js';
import { Moment } from '../../dna/ui/Moment.js';
import { Num } from '../../dna/ui/Num.js';
import { Fact, Facts } from '../../dna/ui/Facts.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import {
  ACT_SIZE,
  APPROVE_LABEL,
  NO_TIME_LIMIT,
  PRICE_LABEL,
  PRICE_MAY_HAVE_CHANGED,
  PRICE_NOTE,
  PROPOSAL_CARD_HEADING,
  SENDING_WORDS,
  SIGNAL_AT,
  SIDE_WORDS,
  SKIP_LABEL,
  WARN_FROM,
} from '../../lib/bots/proposalWords.js';
import { useProposalCard, type Decision } from './useProposalCard.js';

export interface ProposalCardProps {
  readonly proposal: ProposalView;
  /** Why the approval is closed now (the bot cannot trade, or its exchange is not working), or `null`. Skipping never is. */
  readonly closedReason: string | null;
  readonly onDecided: (decision: Decision) => void;
  readonly onStale: (words: string) => void;
  /** The API said the exchange is not answering: the page reads which exchange is not working. */
  readonly onExchangeSilent: () => void;
}

/**
 * The proposal of a manual bot (docs/design/data-pages.md, "The proposal card"): the act and its size, the alert's price, and the moments
 * - the alert and the time the price may have changed from - printed in absolute time and never counted down (rule 27: a count that is not
 * live turns false on a page left open). There is no deadline to print: a proposal never expires by time, and the card says what does close it (ADR-11). The page's one filled button is "אישור הפקודה", beside the outline "דילוג על ההצעה".
 * Approving is not asked twice: the card names the act, the size and what closes it, and is the confirmation. While a decision is sent both
 * buttons are `aria-disabled`, never `disabled`; a refusal is an alert with the focus back on the button. The warning that the price has
 * changed comes from the server's clock (`phase`), and the hour it starts is always printed, since a card loaded earlier does not update.
 */
export const ProposalCard = ({
  proposal,
  closedReason,
  onDecided,
  onStale,
  onExchangeSilent,
}: ProposalCardProps) => {
  const headingId = useId();
  const closedNoteId = useId();
  const { sending, error, approveButton, skipButton, approve, skip } = useProposalCard({
    proposal,
    onDecided,
    onStale,
    onExchangeSilent,
  });
  const busy = sending !== null;

  return (
    <Card as="section" aria-labelledby={headingId}>
      <h2 id={headingId} className="text-section font-semibold">
        {PROPOSAL_CARD_HEADING}: {SIDE_WORDS[proposal.side]} <bdi>{proposal.symbol}</bdi>
      </h2>
      <p className="text-lead">
        {SIDE_WORDS[proposal.side]} של <bdi>{proposal.symbol}</bdi>: {ACT_SIZE[proposal.side]}
      </p>
      <p>
        {PRICE_LABEL} <Num>{proposal.price}</Num>. {PRICE_NOTE}
      </p>

      <Facts>
        <Fact term={SIGNAL_AT}>
          <Moment iso={proposal.signalReceivedAt} />
        </Fact>
        <Fact term={WARN_FROM}>
          <Moment iso={proposal.warnAt} />
        </Fact>
      </Facts>
      <p className="text-small text-muted">{NO_TIME_LIMIT}</p>

      {proposal.phase === 'price_may_have_changed' && (
        <Alert tone="info" silent icon={AlertTriangleIcon}>
          {PRICE_MAY_HAVE_CHANGED}
        </Alert>
      )}
      {closedReason !== null && (
        <div id={closedNoteId}>
          <Alert tone="info" silent>
            {closedReason}
          </Alert>
        </div>
      )}
      {error !== null && <Alert tone="error">{error}</Alert>}

      <div className="flex flex-col gap-3 min-[520px]:flex-row">
        <Button
          ref={approveButton}
          // The reason the approval is closed is read with the button, not only seen above it.
          aria-describedby={closedReason === null ? undefined : closedNoteId}
          loading={sending === 'approve'}
          disabled={closedReason !== null || busy}
          onClick={() => void approve()}
        >
          {APPROVE_LABEL}
        </Button>
        <Button
          ref={skipButton}
          variant="outline"
          loading={sending === 'skip'}
          disabled={busy}
          onClick={() => void skip()}
        >
          {SKIP_LABEL}
        </Button>
      </div>
      {busy && (
        <p className="text-small text-muted" role="status">
          {SENDING_WORDS}
        </p>
      )}
    </Card>
  );
};
