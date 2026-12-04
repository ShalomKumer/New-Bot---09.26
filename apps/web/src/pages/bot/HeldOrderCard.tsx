import { useId } from 'react';
import type { HeldOrderView } from '../../api/heldOrdersClient.js';
import { Moment } from '../../dna/ui/Moment.js';
import { Fact, Facts } from '../../dna/ui/Facts.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import {
  DISMISS_LABEL,
  HELD_CARD_HEADING,
  HELD_NO_LIMIT,
  HELD_NO_LIMIT_KEY,
  HELD_PRICE_NOTE,
  HELD_SINCE,
  HELD_WHY,
  HELD_WHY_KEY,
  RESUME_LABEL,
} from '../../lib/bots/heldOrderWords.js';
import { ACT_SIZE, SENDING_WORDS, SIDE_WORDS, SIGNAL_AT } from '../../lib/bots/proposalWords.js';
import { useHeldOrderCard, type HeldDecision } from './useHeldOrderCard.js';

export interface HeldOrderCardProps {
  readonly order: HeldOrderView;
  /** Why sending is closed now (the bot cannot trade, or its exchange is not working), or `null`. Giving up is never closed. */
  readonly closedReason: string | null;
  readonly onDecided: (decision: HeldDecision) => void;
  readonly onStale: (words: string) => void;
  readonly onExchangeSilent: () => void;
}

/**
 * An order that waits for its owner (docs/engine.md, ADR-7), in the look of the proposal card: the act and its size, why it did not happen, and
 * the moments printed and never counted down. It has no time limit, and it says what would close it. "שליחת הפקודה עכשיו" is the page's filled
 * button beside the outline "ויתור על הפקודה"; as with a proposal, the card is the confirmation and asks no second question. While a decision
 * is sent both buttons are `aria-disabled`, never `disabled`; a refusal is an alert with the focus back on the button.
 */
export const HeldOrderCard = ({
  order,
  closedReason,
  onDecided,
  onStale,
  onExchangeSilent,
}: HeldOrderCardProps) => {
  const headingId = useId();
  const closedNoteId = useId();
  const { sending, error, sendButton, dismissButton, send, dismiss } = useHeldOrderCard({
    order,
    onDecided,
    onStale,
    onExchangeSilent,
  });
  const busy = sending !== null;
  // The exchange refused the bot's key: its own words. Every other reason (and a row held before the reason was stored) is the exchange not answering.
  const keyRefused = order.reason === 'key_rejected';

  return (
    <Card as="section" aria-labelledby={headingId}>
      <h2 id={headingId} className="text-section font-semibold">
        {HELD_CARD_HEADING}: {SIDE_WORDS[order.side]} <bdi>{order.symbol}</bdi>
      </h2>
      <p className="text-lead">
        {SIDE_WORDS[order.side]} של <bdi>{order.symbol}</bdi>: {ACT_SIZE[order.side]}
      </p>
      <p>{keyRefused ? HELD_WHY_KEY : HELD_WHY}</p>
      <p>{HELD_PRICE_NOTE}</p>

      <Facts>
        <Fact term={SIGNAL_AT}>
          <Moment iso={order.signalReceivedAt} />
        </Fact>
        <Fact term={HELD_SINCE}>
          <Moment iso={order.heldAt} />
        </Fact>
      </Facts>
      <p className="text-small text-muted">{keyRefused ? HELD_NO_LIMIT_KEY : HELD_NO_LIMIT}</p>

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
          ref={sendButton}
          // The reason sending is closed is read with the button, not only seen above it.
          aria-describedby={closedReason === null ? undefined : closedNoteId}
          loading={sending === 'resume'}
          disabled={closedReason !== null || busy}
          onClick={() => void send()}
        >
          {RESUME_LABEL}
        </Button>
        <Button
          ref={dismissButton}
          variant="outline"
          loading={sending === 'dismiss'}
          disabled={busy}
          onClick={() => void dismiss()}
        >
          {DISMISS_LABEL}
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
