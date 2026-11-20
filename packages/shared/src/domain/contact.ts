import { z } from 'zod';

/** What a message to the operator is about. One list: the API accepts only these, the form offers them. */
export const CONTACT_TOPICS = [
  'account',
  'bots',
  'exchange',
  'privacy',
  'accessibility',
  'other',
] as const;
export const contactTopicSchema = z.enum(CONTACT_TOPICS);
export type ContactTopic = z.infer<typeof contactTopicSchema>;

/** The shortest and the longest a message to the operator may be (after trimming); the form and the API share them. */
export const CONTACT_MESSAGE_MIN_LENGTH = 10;
export const CONTACT_MESSAGE_MAX_LENGTH = 2000;

/**
 * How many days a message from a visitor (no account) is kept. The ONE place it is written: the database expires
 * the row after this long, the contact form tells the visitor so, and the privacy policy says so (iron rules L1, L5).
 * Changing it changes the policy text, so it moves that document's version.
 */
export const CONTACT_VISITOR_MESSAGE_DAYS = 180;

/**
 * A run of this many letters, digits, `-` and `_` is what an exchange key or a token looks like (Binance
 * keys are 64 characters). A message that holds one is refused: a key pasted into a help request would be
 * stored in plain text and shown to the operator, and nobody should ever have to ask for it. The run must hold a
 * letter AND a digit - a line of dashes or a long word is not a key, and a random key has both.
 */
const KEY_SHAPED_RUN = /[A-Za-z0-9_-]{32,}/g;

/** True for a text that holds something shaped like a key. Used by the form (before sending) and by the API. */
export const looksLikeSecret = (text: string): boolean =>
  (text.match(KEY_SHAPED_RUN) ?? []).some((run) => /[A-Za-z]/.test(run) && /\d/.test(run));

/**
 * What is not plain text: a control character other than a line break and a tab (NUL included), a C1 control, the
 * line and paragraph separators, and the characters that change the direction of the text around them (the
 * embeddings, overrides and isolates). The last are how a line is made to display as something it is not; a
 * left-to-right or right-to-left MARK is ordinary in Hebrew text and stays.
 */
const isPlainText = (text: string): boolean => {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    const control = code < 0x20 || (code >= 0x7f && code <= 0x9f);
    if (control && code !== 0x09 && code !== 0x0a && code !== 0x0d) return false;
    if (code === 0x2028 || code === 0x2029) return false;
    if ((code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) return false;
  }
  return true;
};

/**
 * The text of a message, trimmed. The secret check is NOT here: it has an error code of its own
 * (`CONTACT_LOOKS_LIKE_SECRET`), so the page can say why in words.
 */
export const contactMessageSchema = z
  .string()
  .trim()
  .min(CONTACT_MESSAGE_MIN_LENGTH)
  .max(CONTACT_MESSAGE_MAX_LENGTH)
  .refine(isPlainText, 'must be text');

/**
 * A message inside a conversation that already exists (`docs/design/support-thread.md`), from either side: the person's next line or the
 * support's answer. The same text rules as a first message - trimmed, plain text, at most `CONTACT_MESSAGE_MAX_LENGTH` - but no minimum
 * beyond one character: "תודה" is a whole reply. The secret check is NOT here, for the reason given above.
 */
export const contactReplySchema = z
  .string()
  .trim()
  .min(1)
  .max(CONTACT_MESSAGE_MAX_LENGTH)
  .refine(isPlainText, 'must be text');

/**
 * Who wrote a message of a conversation: the person who owns it, or the support. Never which operator - the person sees "התמיכה", and the
 * operator who answered is known to the security log alone.
 */
export const THREAD_AUTHORS = ['person', 'support'] as const;
export type ThreadAuthor = (typeof THREAD_AUTHORS)[number];
