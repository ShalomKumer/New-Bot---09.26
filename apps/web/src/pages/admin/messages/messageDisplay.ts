import { contactTopicSchema } from '@app/shared';
import type { AdminMessageSender } from '../../../api/adminMessagesClient.js';
import { CONTACT_TOPIC_LABELS } from '../../../lib/contactTopics.js';
import { labelOr } from '../../../lib/labels.js';

/** The topic in words; a topic this page has no words for (a newer API) is shown as it came. */
export const topicLabel = (topic: string): string =>
  contactTopicSchema.safeParse(topic).success ? labelOr(CONTACT_TOPIC_LABELS, topic) : topic;

export const LINK =
  'rounded-full text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

export const REPLY_SUBJECT = 'בנוגע לפנייה שלך';

/** The words a screen reader needs to tell two identical buttons apart. */
export const whoOf = (from: AdminMessageSender): string =>
  from.kind === 'visitor' ? from.email : (from.email ?? 'חשבון שנמחק');
