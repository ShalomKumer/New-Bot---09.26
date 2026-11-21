import { CONTACT_TITLE } from '../contact/content.js';

/**
 * The words of the conversation with the support (docs/design/support-thread.md): what the person's page, the operator's reader and the two
 * boxes say. The design's own sentences, kept in one place so the two sides and the tests read the same ones. Nothing here promises a time
 * of reply (H1) or a live chat.
 */

/**
 * The name of the person's link and page. ONE constant: the bar's link, the page's title and the privacy policy's test read it, so a
 * rename that the policy does not follow fails a test (the policy's text names this page and is pinned by a fingerprint).
 */
export const MESSAGES_LINK = 'הפניות שלי';

/** The person's own page and its box. */
export const PERSON_THREAD = {
  title: MESSAGES_LINK,
  newThread: 'פנייה חדשה',
  back: 'לכל הפניות',
  listLabel: 'הפניות',
  entriesLabel: 'ההודעות בפנייה',
  more: 'טעינת עוד פניות',
  you: 'אתם',
  support: 'התמיכה',
  boxLabel: 'התשובה שלכם',
  /** In a closed conversation the box is for a new message, and says that it opens the conversation again. */
  boxLabelClosed: 'הודעה חדשה',
  hint: 'עד 2,000 תווים',
  send: 'שליחה',
  sending: 'שולחים...',
  /** The fixed line of the support in every conversation: no advice, and never a password, a code or a key. */
  supportNote: 'התמיכה לא נותנת ייעוץ השקעות, ולעולם לא תבקש סיסמה, קוד אימות או מפתח.',
  /** What happens to the text (iron rule L5); it must say what the privacy policy says (a test reads the policy). */
  keptNote:
    'ההודעה נשמרת כל עוד החשבון קיים, ונמחקת יחד איתו. רק מפעיל האתר ומי שהוא הסמיך לטפל בפניות רואים אותה. פרטים ב',
  policy: 'מדיניות הפרטיות',
  /** No promised time, and a way to stop a running bot that does not wait for an answer. */
  waiting:
    'הפנייה נשלחה ועדיין לא נענתה. אין זמן מענה מובטח. אם בוט פועל וצריך לעצור אותו, אפשר להשהות אותו בעמוד הבוטים בלי לחכות לתשובה.',
  /** No date: the API does not tell the person when it was closed. */
  closed: 'הפנייה נסגרה. הודעה חדשה כאן תפתח אותה מחדש.',
  emptyTitle: 'עוד לא פניתם אלינו.',
  emptyBody: `פנייה חדשה נכתבת בעמוד "${CONTACT_TITLE}". התשובה תופיע כאן, וסימן עם מספר יופיע בסרגל העליון.`,
  notFound: 'הפנייה לא נמצאה. ייתכן שהיא נמחקה.',
} as const;

/** The operator's reader and its box. */
export const SUPPORT_THREAD = {
  entriesLabel: 'ההודעות בפנייה',
  client: 'הלקוח',
  support: 'התמיכה',
  boxLabel: 'תשובה ללקוח',
  hint: 'עד 2,000 תווים. הלקוח יראה את התשובה כ"התמיכה", בלי שמכם.',
  send: 'שליחת תשובה',
  sending: 'שולחים...',
  /** Text only, and the support's own fixed line. */
  replyNote:
    'טקסט בלבד: בלי קישורים ובלי קבצים. התמיכה לא נותנת ייעוץ השקעות, ולעולם לא מבקשת סיסמה, קוד אימות או מפתח.',
  /** What the log does: the reply is recorded before it is sent, and a record that fails is a reply that is not sent. */
  logNote: 'התשובה נרשמת ביומן האבטחה לפני שהיא נשלחת. אם הרישום נכשל, היא לא נשלחת.',
  closed: 'הפנייה טופלה. אם הלקוח יכתוב שוב, היא תיפתח מחדש.',
  visitor: 'מבקר בלי חשבון: אין לו שיחה באתר, והתשובה היא במייל.',
  back: 'לכל הפניות',
} as const;

/**
 * The sentence at the end of the contact form, for a signed-in person only (a visitor has no conversation): where the message goes on.
 * The link is `MESSAGES_LINK`. It promises no answer and no time.
 */
export const CONTACT_SENT_CONVERSATION = {
  before: 'את הפנייה, ואת התשובות של התמיכה אם יהיו, אפשר לראות ולהמשיך ב',
  after: '.',
} as const;

/** What the flags of a conversation say, as the person reads them. */
export const PERSON_FLAGS = {
  new_reply: 'תשובה חדשה',
  waiting: 'ממתינה לתשובה',
  answered: 'נענתה',
  closed: 'נסגרה',
} as const;

/** What the flags of a conversation say, as the operator reads them. */
export const SUPPORT_FLAGS = {
  waiting_for_support: 'ממתינה לתשובה שלכם',
  reopened: 'נפתחה מחדש',
  waiting_for_person: 'ממתינה ללקוח',
  handled: 'טופלה',
} as const;

/** Said through the announcer when a reply was stored. */
export const REPLY_SENT = 'התשובה נשלחה';

/** What a failed send leaves the person with: the words of the reason come first (they say what to try), and then this. */
export const TEXT_KEPT = 'מה שכתבתם נשאר בתיבה.';
