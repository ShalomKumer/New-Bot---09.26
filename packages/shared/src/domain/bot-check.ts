/**
 * The check that keeps bots out of the public forms (iron rule S7, `docs/bot-check.md`): the page proves a visitor is a person with
 * Cloudflare's Turnstile, and the API asks Cloudflare whether that proof is good before it does anything with the form.
 * The names live here so the API and the web agree on them, and a test pins them.
 */

/** The header that carries the proof (the token the widget made). It is a header, not a field, so no form's schema changes. */
export const BOT_CHECK_HEADER = 'x-bot-check';

/**
 * The forms that are checked, each under its own action. A token is made for one action and refused for another, so a proof made on
 * the contact form cannot be spent on registration. Turnstile allows 32 letters, digits, `_` and `-` in an action.
 * Signing in is NOT here on purpose: a person with a bot on real money must always be able to sign in and stop it, even while
 * Cloudflare is down or blocked on their network (`docs/bot-check.md`).
 */
export const BOT_CHECK_ACTIONS = ['register', 'password-reset', 'contact'] as const;

export type BotCheckAction = (typeof BOT_CHECK_ACTIONS)[number];

/** The longest token Turnstile makes (its own limit): a longer header is refused before anything is asked of Cloudflare. */
export const BOT_CHECK_TOKEN_MAX_LENGTH = 2048;

/** The two answers of the check. The page turns each into words of its own; the server's text is never shown. */
export const BOT_CHECK_ERROR_CODES = {
  /** The proof is missing, wrong, spent, or made for another form: the visitor tries again. */
  failed: 'BOT_CHECK_FAILED',
  /** Cloudflare could not be asked (or the site's own key is wrong): nobody can pass the check now. */
  unavailable: 'BOT_CHECK_UNAVAILABLE',
} as const;

export type BotCheckErrorCode = (typeof BOT_CHECK_ERROR_CODES)[keyof typeof BOT_CHECK_ERROR_CODES];

/** What `GET /api/bot-check` answers: the site's public key, or null when the check is off (a development machine, the tests). */
export interface BotCheckConfig {
  readonly siteKey: string | null;
}
