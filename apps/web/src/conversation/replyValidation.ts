import { CONTACT_MESSAGE_MAX_LENGTH, contactReplySchema, looksLikeSecret } from '@app/shared';
import { SECRET_IN_MESSAGE } from '../api/messages.js';

/** Which side is writing: the person's own words, or the support's answer. */
export type ReplySide = 'person' | 'support';

/** The refusal of a text shaped like a key, in the words of the side that wrote it. */
export const secretWords = (side: ReplySide): string =>
  side === 'person'
    ? SECRET_IN_MESSAGE
    : 'בתשובה יש רצף שנראה כמו מפתח או קוד סודי. מחקו אותו ושלחו שוב.';

/**
 * The checks of the API, asked before a reply is sent: a convenience, never the authority (the API checks again). They are the rules of
 * `contactReplySchema` - trimmed, at least one character, at most 2,000, plain text - and a key-shaped text, which has a message of its
 * own. NOT the first message's rules (`pages/contact/validation.ts` asks for ten characters): "תודה" is a whole reply. A text that is
 * too long is never cut by the box; the sentence says the limit. The message for a text that cannot be sent; nothing for one that can.
 */
export const validateReply = (value: string, side: ReplySide): string | undefined => {
  const parsed = contactReplySchema.safeParse(value);
  if (!parsed.success) {
    const code = parsed.error.issues[0]?.code;
    if (code === 'too_small')
      return side === 'person' ? 'כתבו הודעה לפני השליחה' : 'כתבו תשובה לפני השליחה';
    if (code === 'too_big') {
      return `${side === 'person' ? 'ההודעה' : 'התשובה'} ארוכה מדי. אפשר עד ${CONTACT_MESSAGE_MAX_LENGTH.toLocaleString('he-IL')} תווים`;
    }
    return side === 'person'
      ? 'בהודעה יש תווים שאי אפשר לשלוח. מחקו אותם ונסו שוב'
      : 'בתשובה יש תווים שאי אפשר לשלוח. מחקו אותם ונסו שוב';
  }
  return looksLikeSecret(parsed.data) ? secretWords(side) : undefined;
};
