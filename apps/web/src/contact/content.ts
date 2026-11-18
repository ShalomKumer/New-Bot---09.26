/**
 * The words of the contact page that the form's checks and the API do not own (those are `pages/contact/validation.ts` and
 * `api/messages.ts`): the title, the sentences around the fields, what happens to the message, and the page that says it was sent.
 * Every sentence is the one the page has always had; the design of docs/design/help-contact.md, round 2, changed none of them.
 */
export const CONTACT_TITLE = 'יצירת קשר';

/** The sentence that points to the help page before the form: the link is the words in `link`, in the middle of the sentence. */
export const CONTACT_LEAD = {
  before: 'כתבו לנו על חשבון, בוט, חיבור לבורסה או פרטיות. אולי כבר יש תשובה ב',
  link: 'עמוד העזרה',
  after: '.',
} as const;

/** What not to write: a key, a password or a code is never needed, and the API refuses a text that looks like a key. */
export const CONTACT_SECRET_NOTE =
  'אל תכתבו כאן סיסמה, קוד אימות או מפתח API. אנחנו לא צריכים אותם לעולם.';

export const CONTACT_FIELDS = {
  email: 'האימייל שלכם',
  /** Under the address: nobody proves it is the writer's, so nothing in an account changes because of such a message. */
  emailNote:
    'נשיב לכתובת הזאת. אף אחד לא מאמת אותה כאן, ולכן לא נשנה דבר בחשבון על סמך פנייה שנשלחה בלי התחברות.',
  topic: 'נושא',
  topicPrompt: 'בחרו נושא',
  message: 'ההודעה',
  messageHint: 'עד 2,000 תווים',
  submit: 'שליחה',
} as const;

/** What happens to the message and where the whole story is (iron rules L1 and L5): the days a visitor's message is kept are the database's. */
export const CONTACT_NOTICE = {
  visitor: {
    before:
      'מה שתכתבו כאן, יחד עם הכתובת, נשמר כדי שנוכל לענות, ורק מפעיל האתר ומי שהוא הסמיך לטפל בפניות רואים אותו. פנייה שנשלחה בלי התחברות נמחקת אחרי ',
    after: ' יום. ',
  },
  account:
    'מה שתכתבו כאן נשמר כדי שנוכל לענות, ורק מפעיל האתר ומי שהוא הסמיך לטפל בפניות רואים אותו. הוא נשמר כל עוד החשבון קיים, ונמחק יחד איתו. ',
  more: 'פרטים מלאים ב',
  policy: 'מדיניות הפרטיות',
} as const;

/** For a signed-in account: the address the answer goes to (no field), and the note for an address that was never verified. */
export const CONTACT_REPLY = {
  before: 'התשובה, אם תהיה, תישלח אל ',
  after: ', כתובת החשבון.',
  unverified: {
    before: 'הכתובת הזאת עוד לא אומתה. אם היא שגויה, אפשר לתקן אותה ב',
    link: 'עמוד אימות הכתובת',
    after: ', או להתנתק ולכתוב כאורח עם כתובת אחרת.',
  },
} as const;

/** The ending: no orange button, because there is no other main act (rule 6 of docs/design/help-contact.md). */
export const CONTACT_SENT = {
  ok: 'הפנייה נשלחה. תודה שכתבתם לנו.',
  toVisitor: 'אם נחזור אליכם, נעשה זאת לכתובת ',
  toAccount: 'אם נחזור אליכם, נעשה זאת לכתובת של החשבון: ',
  note: 'אנחנו קוראים כל פנייה, אבל לא מתחייבים לזמן תשובה. אם העניין דחוף ונוגע לבוט שרץ, עצרו אותו בעצמכם, כמתואר בעמוד העזרה.',
  help: 'לעמוד העזרה',
  /** Said by the page's announcer, because the form that held the focus is gone. */
  announcement: 'הפנייה נשלחה',
} as const;
