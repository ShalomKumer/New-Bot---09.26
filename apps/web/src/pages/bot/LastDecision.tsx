import { forwardRef, useId } from 'react';
import type { LastProposalView } from '../../api/proposalsClient.js';
import { Moment } from '../../dna/ui/Moment.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import {
  LAST_STATE_WORDS,
  ORDER_NOT_WRITTEN_YET,
  SIDE_WORDS,
  orderOutcomeWords,
} from '../../lib/bots/proposalWords.js';
import { LAST_DECISION_AT, LAST_DECISION_HEADING } from './botPageWords.js';

export interface LastDecisionProps {
  readonly last: LastProposalView;
}

/**
 * What became of the bot's last proposal in the past day (docs/design/data-pages.md, the states "approved", "skipped" and "expired" of the
 * card, and the note of `docs/engine.md`: an approval whose order the worker could not send in time ends skipped while the proposal reads
 * approved - so the page shows the ORDER'S outcome beside an approval, never just "approved"). Plain facts in words chosen from closed
 * lists; the exchange's own text never gets here. The line takes the focus after a decision (the card it replaced is gone), so it is a
 * target and not a live region: the announcer says the same words once.
 */
export const LastDecision = forwardRef<HTMLParagraphElement, LastDecisionProps>(
  ({ last }, statusRef) => {
    const headingId = useId();
    return (
      <Card as="section" aria-labelledby={headingId}>
        <h2 id={headingId} className="text-section font-semibold">
          {LAST_DECISION_HEADING}
        </h2>
        <p ref={statusRef} tabIndex={-1} className="outline-none">
          {LAST_STATE_WORDS[last.state]}: {SIDE_WORDS[last.side]} <bdi>{last.symbol}</bdi>
          {last.decidedAt !== null && (
            <>
              {' '}
              {LAST_DECISION_AT} <Moment iso={last.decidedAt} />
            </>
          )}
        </p>
        {last.state === 'approved' && (
          <p>{last.order === null ? ORDER_NOT_WRITTEN_YET : orderOutcomeWords(last.order)}</p>
        )}
      </Card>
    );
  },
);
LastDecision.displayName = 'LastDecision';
