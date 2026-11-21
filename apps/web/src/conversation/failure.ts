import { ApiError } from '../api/http.js';
import { describeError } from '../api/messages.js';
import { TEXT_KEPT } from './content.js';
import { secretWords, type ReplySide } from './replyValidation.js';

/**
 * What a failed send means for the box. The page branches on the CODE, never the status: the two 429s of these routes (the limit of the
 * day and the limit per address) and the two 503s (a reply that could not be recorded, and the service itself) are different things.
 *
 * - `secret`: the text looks like a key; it is an error under the field.
 * - `limit`: the 50 of the day are used; the field turns read-only with a notice. Only this code does it.
 * - `closed`: the conversation was closed under the writer; the page loads it again.
 * - `alert`: any other reason, as an alert; the text stays in the box.
 */
export type Failure =
  | { readonly kind: 'secret'; readonly text: string }
  | { readonly kind: 'limit'; readonly text: string }
  | { readonly kind: 'closed'; readonly text: string }
  | { readonly kind: 'alert'; readonly text: string };

/** The codes whose own words already say that the text stays in the box, or that nothing more can be done. */
const SELF_CONTAINED = new Set(['REPLY_NOT_RECORDED', 'CONTACT_NO_THREAD']);

/** The first words of a failure: that the text was not sent. */
const notSent = (side: ReplySide): string =>
  side === 'person' ? 'ההודעה לא נשלחה' : 'התשובה לא נשלחה';

/** Maps whatever a send threw to what the box does and says. */
export const failureOf = (error: unknown, side: ReplySide): Failure => {
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === 'CONTACT_LOOKS_LIKE_SECRET') return { kind: 'secret', text: secretWords(side) };
  if (code === 'CONTACT_DAILY_LIMIT') return { kind: 'limit', text: `${describeError(error)}.` };
  if (code === 'CONTACT_THREAD_CLOSED') return { kind: 'closed', text: `${describeError(error)}.` };
  if (code !== undefined && SELF_CONTAINED.has(code)) {
    return { kind: 'alert', text: `${describeError(error)}.` };
  }
  return { kind: 'alert', text: `${notSent(side)}: ${describeError(error)}. ${TEXT_KEPT}` };
};
