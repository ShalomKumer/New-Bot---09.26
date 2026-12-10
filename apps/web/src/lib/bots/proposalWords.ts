import type {
  FailureKind,
  OrderSide,
  OrderSkipReason,
  OrderStatus,
  ProposalState,
} from '@app/shared';

// The words about a proposal and about what became of the order an approval made, said by the card, the bot's page and the lists. The
// exchange's own text is never shown (S4): the page chooses its words from a CLOSED list, and a `Record` over each list means a value
// added to it fails the typecheck until it has words. A number that has not happened yet is not 0 (rule 25), and an order that may have
// been sent is never said to be "no trade" (`unconfirmed`).

export const SIDE_WORDS: Readonly<Record<OrderSide, string>> = { buy: 'קנייה', sell: 'מכירה' };

export const PROPOSAL_CARD_HEADING = 'הצעה לאישור';
export const APPROVE_LABEL = 'אישור הפקודה';
export const SKIP_LABEL = 'דילוג על ההצעה';
export const NO_PROPOSAL = 'אין עכשיו הצעה שממתינה לאישור. כשהאסטרטגיה תשלח אות, הוא יופיע כאן.';

/** What an approval does, said before it is pressed: the size of the order (the act and the pair come before it, on the card). */
export const ACT_SIZE: Readonly<Record<OrderSide, string>> = {
  buy: 'הבוט יקנה בפקודת שוק בכל היתרה שבתת-החשבון.',
  sell: 'הבוט ימכור בפקודת שוק את כל הכמות שבתת-החשבון.',
};

/** The alert's price, said with what it is: the number goes between these two, as a run of its own. */
export const PRICE_LABEL = 'מחיר האות:';
export const PRICE_NOTE = 'הפקודה היא פקודת שוק, והמילוי עשוי להיות במחיר שונה.';

/** The card never counts down (rule 27): it prints the moments, and the page does not keep time. */
export const SIGNAL_AT = 'האות התקבל';
export const WARN_FROM = 'המחיר עשוי להיות שונה מהשעה';

/** A proposal has no moment it expires at (docs/engine.md, ADR-11): the card says so, and what does close it, instead of a deadline. */
export const NO_TIME_LIMIT =
  'אין לה מועד תפוגה: היא מחכה להחלטה שלכם. היא נסגרת בלי להישלח אם תדלגו עליה, אם יגיע אות חדש, או אם הבוט יושהה או ישתנה.';

/** Shown once the server says the warning time has passed. */
export const PRICE_MAY_HAVE_CHANGED =
  'עברו יותר מ-30 דקות מהאות, והמחיר כנראה השתנה. אם תאשרו, הפקודה תתבצע במחיר השוק של רגע האישור.';

export const SENDING_WORDS = 'שולח את ההחלטה…';
export const APPROVED_STATUS = 'האישור התקבל, הפקודה ממתינה לשליחה לבורסה';
export const SKIPPED_STATUS = 'דילגתם על ההצעה. לא נשלח דבר, והבוט ימתין לאות הבא';
export const APPROVAL_FAILED_PREFIX = 'האישור לא בוצע. ';
export const SKIP_FAILED_PREFIX = 'הדילוג לא בוצע. ';

/** What each state of a proposal that is no longer waiting says about the last decision. */
export const LAST_STATE_WORDS: Readonly<Record<ProposalState, string>> = {
  waiting: 'ההצעה ממתינה להחלטה',
  approved: 'אישרתם את ההצעה האחרונה',
  skipped: 'דילגתם על ההצעה האחרונה. לא נשלח דבר',
  expired: 'ההצעה האחרונה פגה בלי החלטה. לא נשלח דבר',
  // Not "of the same side": a sell can also replace an unapproved buy of a bot that may still hold the coin (ADR-11).
  replaced: 'אות חדש החליף את ההצעה האחרונה. לא נשלח דבר',
  cancelled_out: 'שני אותות הפוכים ביטלו זה את זה, ולכן לא נשלח דבר',
  cancelled: 'ההצעה האחרונה בוטלה, כי הבוט כבר לא יכול לסחור בה. לא נשלח דבר',
};

/** What became of the order of an approval, by its state. `failed` and `skipped` add their own sentence below. */
export const ORDER_STATUS_WORDS: Readonly<Record<OrderStatus, string>> = {
  pending: 'הפקודה ממתינה לשליחה לבורסה',
  submitted: 'הפקודה נשלחה לבורסה, ועוד לא התקבלה תשובה',
  // Neutral on purpose: an order waits for its owner for more than one reason (the exchange did not answer, or refused the bot's key).
  held: 'הפקודה לא בוצעה, והיא מחכה להחלטה שלכם',
  filled: 'הפקודה בוצעה במלואה',
  partially_filled: 'הפקודה בוצעה חלקית',
  rejected: 'הבורסה דחתה את הפקודה',
  failed: 'הפקודה נכשלה',
  skipped: 'הפקודה לא נשלחה',
  unconfirmed: 'לא ידוע אם הפקודה בוצעה. ייתכן שנשלחה לבורסה: בדקו שם לפני שתחליטו על צעד נוסף',
};

/** Why an order failed, by the kind our own classification gave it. */
export const FAILURE_KIND_WORDS: Readonly<Record<FailureKind, string>> = {
  transient: 'תקלה זמנית בבורסה',
  insufficient_balance: 'אין בתת-החשבון מספיק יתרה לפקודה',
  invalid_credentials: 'הבורסה לא מקבלת את המפתח',
  permission_denied: 'למפתח אין הרשאת מסחר',
  symbol_unsupported: 'הבורסה לא תומכת בזוג הזה',
  duplicate_order: 'הבורסה זיהתה פקודה כפולה',
  unknown: 'סיבה לא ידועה',
};

/** Why an order was never sent. */
export const SKIP_REASON_WORDS: Readonly<Record<OrderSkipReason, string>> = {
  stale: 'הפקודה לא נשלחה בזמן, ולכן בוטלה כדי שלא תתבצע במחיר רחוק',
  bot_not_active: 'הבוט הושהה לפני שהפקודה נשלחה',
  account_unusable: 'הבורסה דחתה את המפתח',
  account_changed: 'הבוט הועבר לתת-חשבון אחר לפני שהפקודה נשלחה',
  connection_gone: 'הבוט נמחק',
  mode_changed: 'מצב המסחר של הבוט השתנה',
  owner_inactive: 'החשבון מושעה',
  nothing_to_sell: 'אין בתת-החשבון מה למכור',
  real_money_not_allowed: 'המסחר בבורסה האמיתית סגור באתר כרגע',
  two_factor_off: 'האימות הדו-שלבי כבוי, והמסחר בכסף אמיתי דורש אותו',
  cancelled_out: 'הגיע אות הפוך בזמן ההמתנה, ושתי הפעולות בוטלו',
  replaced: 'הגיע אות חדש מאותו צד בזמן ההמתנה, והוא החליף אותה',
  dismissed_by_owner: 'ויתרתם עליה',
};

/** The sentence about the order of an approval: its state and, for a failure or a skip, the closed reason. */
export const orderOutcomeWords = (order: {
  readonly status: OrderStatus;
  readonly skipReason: OrderSkipReason | null;
  readonly failureKind: FailureKind | null;
}): string => {
  const base = ORDER_STATUS_WORDS[order.status];
  if (order.status === 'skipped' && order.skipReason !== null) {
    return `${base}: ${SKIP_REASON_WORDS[order.skipReason]}`;
  }
  if ((order.status === 'failed' || order.status === 'rejected') && order.failureKind !== null) {
    return `${base}: ${FAILURE_KIND_WORDS[order.failureKind]}`;
  }
  return base;
};

/** An approval whose order the worker has not written yet: said in its own words, never as a sent order. */
export const ORDER_NOT_WRITTEN_YET = 'הפקודה עוד לא נרשמה. היא תרשם ותישלח בקרוב';

export const WAITING_FLAG = 'הצעה לאישור';
