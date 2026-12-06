import type { BotNumbers, PersonNumbers } from '@app/shared';
import type { HttpClient } from './http.js';

/**
 * Everything the app asks of the API about the numbers of the person's OWN bots (`/api/bot-numbers`, docs/engine.md, ADR-12 and ADR-13): what a
 * bot holds, its trades, its closed result and its open position. Read only. The answers are built from named fields by the API, so a page reads
 * them as they are and adds nothing to them. A person who has not accepted the documents in force is refused (`403 LEGAL_CONSENT_REQUIRED`).
 */
export interface BotNumbersClient {
  /** Every bot of the person, newest first, and the totals of each network. */
  forPerson(): Promise<PersonNumbers>;
  /** One bot's numbers; another person's bot and one that does not exist both answer `404`. */
  forBot(connectionId: string): Promise<BotNumbers>;
}

/** What the bot numbers client is built from. */
export interface BotNumbersClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with the other clients. */
  readonly http: HttpClient;
}

const BASE = '/api/bot-numbers';

/** Builds the bot numbers client: each method is one call of the API. */
export const createBotNumbersClient = ({ http }: BotNumbersClientOptions): BotNumbersClient => ({
  forPerson: () => http.request<PersonNumbers>(BASE, { method: 'GET' }),
  forBot: (connectionId) =>
    http
      .request<{ numbers: BotNumbers }>(`${BASE}/${encodeURIComponent(connectionId)}`, {
        method: 'GET',
      })
      .then((payload) => payload.numbers),
});
