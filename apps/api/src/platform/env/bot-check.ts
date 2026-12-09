import type { Env } from './schema.js';

/** What the bot check needs: the public key the page shows, the secret key only the server holds, and the site's own hostname. */
export interface BotCheckSettings {
  readonly siteKey: string;
  readonly secretKey: string;
  /**
   * The hostname Cloudflare must say the proof was made on: the site's own, in production. Elsewhere null, because Cloudflare's dummy
   * keys (used on a development machine and in a rehearsal) always answer `example.com`.
   */
  readonly expectedHostname: string | null;
}

/** The bot check's settings, or null when the check is off (a development machine and the tests: neither key is set). */
export const botCheckSettings = (env: Env): BotCheckSettings | null => {
  if (env.TURNSTILE_SITE_KEY === undefined || env.TURNSTILE_SECRET_KEY === undefined) {
    return null;
  }
  return {
    siteKey: env.TURNSTILE_SITE_KEY,
    secretKey: env.TURNSTILE_SECRET_KEY,
    expectedHostname: env.NODE_ENV === 'production' ? new URL(env.WEB_APP_URL).hostname : null,
  };
};
