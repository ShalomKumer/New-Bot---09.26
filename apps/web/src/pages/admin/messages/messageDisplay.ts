import { contactTopicSchema } from '@app/shared';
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
