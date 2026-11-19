import type { ContactTopic } from '@app/shared';

/** The topics of a message to the operator, in words. A `Record`: a topic added to the list without its words does not compile. */
export const CONTACT_TOPIC_LABELS: Readonly<Record<ContactTopic, string>> = {
  account: 'החשבון וההתחברות',
  bots: 'בוטים ואסטרטגיות',
  exchange: 'חיבור לבורסה ומפתחות',
  privacy: 'פרטיות ומידע אישי',
  accessibility: 'נגישות',
  other: 'אחר',
};
