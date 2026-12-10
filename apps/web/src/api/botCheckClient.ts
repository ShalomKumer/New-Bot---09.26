import type { BotCheckConfig } from '@app/shared';
import type { HttpClient } from './http.js';

/** What the pages of the three public forms ask of the API before they show the check: nothing but the site's public key. */
export interface BotCheckClient {
  /** The public key of Cloudflare's widget, or null when the check is off (a development machine). */
  siteKey(): Promise<string | null>;
}

export interface BotCheckClientOptions {
  readonly http: HttpClient;
}

/** Builds the client of the bot check: one call of the API, which a visitor may make, so a 401 is not an expired session to renew. */
export const createBotCheckClient = ({ http }: BotCheckClientOptions): BotCheckClient => ({
  siteKey: async () => {
    const config = await http.request<BotCheckConfig>('/api/bot-check', {
      method: 'GET',
      refreshOnUnauthorized: false,
    });
    return typeof config.siteKey === 'string' && config.siteKey.length > 0 ? config.siteKey : null;
  },
});
