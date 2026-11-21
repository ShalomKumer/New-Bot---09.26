import type { ThreadAuthor } from './contact.js';

/**
 * What a conversation's facts say in words (`docs/design/support-thread.md`): one function per side, so the list, the reader and the
 * API's counts cannot read the same facts two ways. The facts are the message's state and who wrote its last reply (`null` while the
 * first message is the only one, and that one is the person's).
 */

/** The person's side: "תשובה חדשה", "ממתינה לתשובה", "נענתה", "נסגרה". */
export const PERSON_THREAD_FLAGS = ['new_reply', 'waiting', 'answered', 'closed'] as const;
export type PersonThreadFlag = (typeof PERSON_THREAD_FLAGS)[number];

/** The operator's side: "ממתינה לתשובה שלכם", "נפתחה מחדש", "ממתינה ללקוח", "טופלה". */
export const SUPPORT_THREAD_FLAGS = [
  'waiting_for_support',
  'reopened',
  'waiting_for_person',
  'handled',
] as const;
export type SupportThreadFlag = (typeof SUPPORT_THREAD_FLAGS)[number];

/** The state of a message, as the inbox knows it. */
export type ThreadState = 'open' | 'handled';

/**
 * Whether the support's last answer is new to the person: it is the last message, and the person has not opened the conversation since
 * it came (`readAt` earlier than the time of the last message, or never). Times are ISO strings or dates.
 */
export const isNewToPerson = (facts: {
  readonly lastReplyBy: ThreadAuthor | null;
  readonly activityAt: string | Date;
  readonly readAt: string | Date | null;
}): boolean =>
  facts.lastReplyBy === 'support' &&
  (facts.readAt === null ||
    new Date(facts.readAt).getTime() < new Date(facts.activityAt).getTime());

/** What the person's list says of a conversation. An answer not read yet is said first, even in a closed conversation. */
export const personThreadFlag = (facts: {
  readonly state: ThreadState;
  readonly lastReplyBy: ThreadAuthor | null;
  readonly newToPerson: boolean;
}): PersonThreadFlag => {
  if (facts.newToPerson) return 'new_reply';
  if (facts.state === 'handled') return 'closed';
  return facts.lastReplyBy === 'support' ? 'answered' : 'waiting';
};

/**
 * What the inbox says of a conversation. "Reopened" lasts while the person's message that opened it again is the last one: once the
 * support answers, or the person writes once more, it is an ordinary turn again.
 */
export const supportThreadFlag = (facts: {
  readonly state: ThreadState;
  readonly lastReplyBy: ThreadAuthor | null;
  readonly activityAt: string | Date;
  readonly reopenedAt: string | Date | null;
}): SupportThreadFlag => {
  if (facts.state === 'handled') return 'handled';
  if (facts.lastReplyBy === 'support') return 'waiting_for_person';
  const reopenedLast =
    facts.reopenedAt !== null &&
    new Date(facts.reopenedAt).getTime() === new Date(facts.activityAt).getTime();
  return reopenedLast ? 'reopened' : 'waiting_for_support';
};
