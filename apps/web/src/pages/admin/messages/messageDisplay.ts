import { contactTopicSchema, supportThreadFlag, type SupportThreadFlag } from '@app/shared';
import type { AdminMessage, AdminMessageSender } from '../../../api/adminMessagesClient.js';
import { CONTACT_TOPIC_LABELS } from '../../../lib/contactTopics.js';
import { labelOr } from '../../../lib/labels.js';

/** The topic in words; a topic this page has no words for (a newer API) is shown as it came. */
export const topicLabel = (topic: string): string =>
  contactTopicSchema.safeParse(topic).success ? labelOr(CONTACT_TOPIC_LABELS, topic) : topic;

export const REPLY_SUBJECT = 'בנוגע לפנייה שלך';

/** The id of the reader beside the list on a wide screen, which the rows control and which stands for the message it shows. */
export const INBOX_READER_ID = 'inbox-reader';

/** The words a screen reader needs to tell two identical buttons apart. */
export const whoOf = (from: AdminMessageSender): string =>
  from.kind === 'visitor' ? from.email : (from.email ?? 'חשבון שנמחק');

/** The first line that says anything, as plain text: the preview of a message in the list. */
export const firstLineOf = (message: AdminMessage): string =>
  message.message
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '') ?? '';

/** The `mailto:` that answers a message: the address as it is (the @ stays), the rest escaped. */
export const replyHref = (address: string): string =>
  `mailto:${encodeURIComponent(address).replace('%40', '@')}?subject=${encodeURIComponent(REPLY_SUBJECT)}`;

/**
 * Whether a message is a conversation the operator can write in: it came from an account that still exists. A visitor's message has no
 * conversation (the answer is by mail, to an address nobody proved), and a deleted account's has nobody left to read it.
 */
export const isThreadable = (message: Pick<AdminMessage, 'from'>): boolean =>
  message.from.kind === 'account' && message.from.email !== null;

/**
 * What the inbox says of a message: whose turn it is in a conversation (the shared rule, the same as the API's count), or only that it is
 * handled, for a message with no conversation. Nothing for an open message that has none.
 */
export const supportFlagOf = (
  message: Pick<AdminMessage, 'from' | 'state' | 'lastAt' | 'lastReplyBy' | 'reopenedAt'>,
): SupportThreadFlag | null => {
  if (!isThreadable(message)) return message.state === 'handled' ? 'handled' : null;
  return supportThreadFlag({
    state: message.state === 'handled' ? 'handled' : 'open',
    lastReplyBy: message.lastReplyBy,
    activityAt: message.lastAt,
    reopenedAt: message.reopenedAt,
  });
};
