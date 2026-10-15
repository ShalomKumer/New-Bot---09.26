/**
 * Rules for the words of the public pages (the help page, the home page), shared so that the two cannot drift apart.
 * The texts are drafts for a lawyer: none of them may promise a result, and none may say what the service costs
 * while free or paid is undecided.
 */

/** A word that sounds like a guarantee or a lack of risk, and any percent figure. */
export const PROMISES =
  /מובטח|מבטיח|ערבות|התחייבות לרווח|ללא סיכון|בלי סיכון|רווח בטוח|הכנסה קבועה|%|אחוז/;

/**
 * A word that names a price or a fee, with or without a one-letter prefix (בחינם, התשלום). Free or paid is not decided
 * (`docs/roadmap.md`), so no public text claims either. A whole word only: "מחירי נכסים" (the risk text) and
 * "לעלות על הסכום" (a loss that can exceed the deposit) are not prices.
 */
export const PRICE_WORDS =
  /(?<![א-ת])[בלהוכמש]?(?:חינם|תשלום|מחיר|מנוי|עמלה|עמלות)(?![א-ת])|(?<![א-ת])(?:עלות|עלויות|עולה|דמי)(?![א-ת])|₪|\$/;

/** A request to send a password, a code or a key to the operator. */
export const ASKS_FOR_SECRET = /(שלחו|כתבו|שלחו לנו|הזינו כאן) (לנו )?(את )?(הסיסמה|המפתח|הקוד)/;
