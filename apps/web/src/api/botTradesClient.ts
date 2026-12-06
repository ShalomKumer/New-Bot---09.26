import type { BotTradesPage } from '@app/shared';
import type { HttpClient } from './http.js';

/**
 * What the app asks of the API about the list of a bot's trades (`GET /api/bot-trades/:id`): one page at a time, newest signal first, a row for
 * each order of one of the person's own bots. Read only. Another person's bot and a missing one both answer `404`; an account that has not
 * accepted the documents in force gets `403 LEGAL_CONSENT_REQUIRED`.
 */
export interface BotTradesClient {
  /** A page of the trades of a bot; `cursor` is the `nextCursor` of the page before. */
  forBot(connectionId: string, cursor?: string): Promise<BotTradesPage>;
}

/** What the bot trades client is built from. */
export interface BotTradesClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with the other clients. */
  readonly http: HttpClient;
}

/** The address of one page: the id and the cursor are data, so whatever they hold cannot add a segment or a parameter. */
const addressOf = (connectionId: string, cursor: string | undefined): string => {
  const path = `/api/bot-trades/${encodeURIComponent(connectionId)}`;
  return cursor === undefined ? path : `${path}?cursor=${encodeURIComponent(cursor)}`;
};

/** Builds the bot trades client: its one method is one call of the API. */
export const createBotTradesClient = ({ http }: BotTradesClientOptions): BotTradesClient => ({
  forBot: (connectionId, cursor) =>
    http.request<BotTradesPage>(addressOf(connectionId, cursor), { method: 'GET' }),
});
