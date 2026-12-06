import type { PersonNumbers } from '@app/shared';
import type { HttpClient } from './http.js';

/**
 * What the operator asks of the API about the numbers of one PERSON's bots (`/api/admin/bot-numbers/:id`, docs/admin.md). Read only, and the
 * answer is exactly what the person sees, never more. Every call is a look that the API writes to the security log BEFORE it answers
 * (`admin.bot_numbers`), so a page makes it only when the operator presses for it.
 */
export interface AdminBotNumbersClient {
  /** Every bot of the person, newest first, and the totals of each network. `404` when there is no such person. */
  ofPerson(userId: string): Promise<PersonNumbers>;
}

/** What the admin bot numbers client is built from. */
export interface AdminBotNumbersClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with the other clients. */
  readonly http: HttpClient;
}

/** Builds the operator's client of a person's numbers. */
export const createAdminBotNumbersClient = ({
  http,
}: AdminBotNumbersClientOptions): AdminBotNumbersClient => ({
  ofPerson: (userId) =>
    http.request<PersonNumbers>(`/api/admin/bot-numbers/${encodeURIComponent(userId)}`, {
      method: 'GET',
    }),
});
