/**
 * Rules for the words of the public pages (the help page, the home page), shared so that the two cannot drift apart.
 * The texts are drafts for a lawyer: none of them may promise a result, and none may say what the service costs
 * while free or paid is undecided.
 */

/** A word that sounds like a guarantee or a lack of risk, and any percent figure. */
export const PROMISES =
  /מובטח|מבטיח|ערבות|התחייבות לרווח|ללא סיכון|בלי סיכון|רווח בטוח|הכנסה קבועה|%|אחוז/;

/** A word that names a price or a fee. Free or paid is not decided (`docs/roadmap.md`), so no public text claims either. */
export const PRICE_WORDS = /חינם|בחינם|מחיר|תשלום|בתשלום|מנוי|עמלה|עמלות|דמי |₪|\$/;

/** A request to send a password, a code or a key to the operator. */
export const ASKS_FOR_SECRET = /(שלחו|כתבו|שלחו לנו|הזינו כאן) (לנו )?(את )?(הסיסמה|המפתח|הקוד)/;
