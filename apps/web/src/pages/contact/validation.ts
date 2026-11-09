import {
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_MESSAGE_MIN_LENGTH,
  CONTACT_TOPICS,
  looksLikeSecret,
  type ContactTopic,
} from '@app/shared';
import { SECRET_IN_MESSAGE } from '../../api/messages.js';

/** The checks of the API, asked before sending: a convenience, never the authority (the API checks again). */

/** Whether a text is one of the contact topics. */
export const isTopic = (value: string): value is ContactTopic =>
  (CONTACT_TOPICS as readonly string[]).includes(value);

/** The message for a topic that is not on the list; nothing for a valid one. */
export const validateTopic = (value: string): string | undefined =>
  isTopic(value) ? undefined : 'נא לבחור נושא';

/** The message for a text that is too short or too long; nothing for a valid one. */
export const validateMessage = (value: string): string | undefined => {
  const text = value.trim();
  if (text.length < CONTACT_MESSAGE_MIN_LENGTH) {
    return `ההודעה קצרה מדי. כתבו לפחות ${String(CONTACT_MESSAGE_MIN_LENGTH)} תווים`;
  }
  if (text.length > CONTACT_MESSAGE_MAX_LENGTH) {
    return `ההודעה ארוכה מדי. אפשר עד ${CONTACT_MESSAGE_MAX_LENGTH.toLocaleString('he-IL')} תווים`;
  }
  if (looksLikeSecret(text)) return SECRET_IN_MESSAGE;
  return undefined;
};
