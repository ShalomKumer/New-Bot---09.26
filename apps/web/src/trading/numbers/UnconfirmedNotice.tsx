import { Alert } from '../../dna/ui/feedback/Alert.js';
import { unconfirmedNotice } from '../../lib/bot-numbers/numbersWords.js';

/** The id of the notice about orders whose outcome is not known, on the page of one bot: the result and the position cards point at it. */
export const UNCONFIRMED_NOTICE_ID = 'bot-numbers-unconfirmed';

/**
 * The notice that an order was sent and its outcome never learned (ADR-12, known limit 6): it may have changed the result and the open
 * position, so the page says the numbers may be off. It stands in a block with an id of its own, so that the cards it qualifies can name it
 * (`aria-describedby`): on the home there is one per network, and an id is never twice on a page.
 */
export const UnconfirmedNotice = ({
  count,
  id = UNCONFIRMED_NOTICE_ID,
}: {
  /** How many orders: the notice is shown only while there is one. */
  readonly count: number;
  readonly id?: string;
}) =>
  count > 0 ? (
    <div id={id}>
      <Alert tone="info">{unconfirmedNotice(count)}</Alert>
    </div>
  ) : null;
