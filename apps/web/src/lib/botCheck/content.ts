/**
 * The words around the bot check (docs/bot-check.md). What the line under a public form says is what the check really does: Cloudflare's
 * own statement (their Turnstile privacy addendum) names the visitor's address, the browser's header and its TLS fingerprint as the signals
 * it reads, and says it needs them to tell a person from a bot. It does not say which cookies or storage it uses, so these words claim neither.
 */
export const BOT_CHECK_NOTICE = {
  /** The line under the form: who checks, what goes to them, and where the whole story is. */
  text: 'הטופס הזה מוגן מרובוטים בעזרת Turnstile של Cloudflare. בזמן הבדיקה נשלחים אליהם כתובת הרשת ופרטי הדפדפן שלכם. ',
  policy: 'הפרטים במדיניות הפרטיות',
  /** Said, and announced, when Cloudflare needs the visitor to tick a box. */
  action: 'כדי להמשיך, סמנו את תיבת האימות שמופיעה כאן',
} as const;
