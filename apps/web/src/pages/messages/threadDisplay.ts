import { personThreadFlag, type PersonThreadFlag } from '@app/shared';
import type { PersonThread, PersonThreadRow } from '../../api/threadsClient.js';
import { PERSON_THREAD } from '../../conversation/content.js';
import { CONTACT_TOPIC_LABELS } from '../../lib/contactTopics.js';

/** A topic in words. A topic that a newer API added and this page does not know is shown as it came, never hidden. */
export const topicTitle = (topic: string): string =>
  (CONTACT_TOPIC_LABELS as Readonly<Record<string, string | undefined>>)[topic] ?? topic;

/** What the list says of a conversation: decided by the rule the API's count uses, from the row's own facts. */
export const rowFlag = (
  row: Pick<PersonThreadRow, 'state' | 'lastBy' | 'newToPerson'>,
): PersonThreadFlag =>
  personThreadFlag({ state: row.state, lastReplyBy: row.lastBy, newToPerson: row.newToPerson });

/** The last line of a conversation, or `undefined` for one with nothing in it. */
export const lastEntryOf = (thread: PersonThread) => thread.messages.at(-1);

/** What the reader says of a conversation: the same rule as the list's, from the last line it holds. */
export const threadFlag = (thread: PersonThread): PersonThreadFlag =>
  personThreadFlag({
    state: thread.state,
    lastReplyBy: lastEntryOf(thread)?.by ?? 'person',
    newToPerson: thread.newToPerson,
  });

/** Whether the person's own line is the last one in an open conversation: it waits for the support, and the page says so. */
export const waitsForSupport = (thread: PersonThread): boolean =>
  thread.state === 'open' && (lastEntryOf(thread)?.by ?? 'person') === 'person';

/** "אתם" or "התמיכה", the way a row names the writer of its last line. */
export const writerName = (by: 'person' | 'support'): string =>
  by === 'support' ? PERSON_THREAD.support : PERSON_THREAD.you;

/** "פנייה אחת" or "N פניות". */
export const threadsCount = (n: number): string => (n === 1 ? 'פנייה אחת' : `${String(n)} פניות`);
