import type { HttpClient } from './http.js';

/**
 * Who wrote a message. An account's address is read from the account when the operator looks; a visitor's is
 * only what was typed - nobody proved the inbox is theirs.
 */
export type AdminMessageSender =
  | {
      readonly kind: 'account';
      readonly userId: string;
      /** `null` when the account no longer exists. */
      readonly email: string | null;
      readonly emailVerified: boolean | null;
    }
  | { readonly kind: 'visitor'; readonly email: string };

/**
 * One message as the operator sees it. `topic` and `state` are plain strings on purpose: a message from a newer
 * (or an older) API is shown as it came, never hidden.
 */
export interface AdminMessage {
  readonly id: string;
  readonly at: string;
  readonly topic: string;
  readonly message: string;
  readonly state: string;
  readonly handledAt: string | null;
  readonly from: AdminMessageSender;
}

export interface AdminMessagesPage {
  readonly messages: readonly AdminMessage[];
  /** The cursor of the next page, or `null` on the last. */
  readonly nextCursor: string | null;
}

export interface ListAdminMessagesQuery {
  /** Open by default. */
  readonly state?: 'open' | 'handled';
  readonly cursor?: string;
}

export interface HandledMessage {
  readonly id: string;
  readonly state: 'handled';
  readonly handledAt: string;
}

/** The operator's inbox. The one write marks a message handled; nothing here changes a person. */
export interface AdminMessagesClient {
  listMessages(query: ListAdminMessagesQuery): Promise<AdminMessagesPage>;
  markHandled(id: string): Promise<HandledMessage>;
}

export interface AdminMessagesClientOptions {
  readonly http: HttpClient;
}

/** Builds the client of the operator's inbox of messages: each method is one call of the API. */
export const createAdminMessagesClient = ({
  http,
}: AdminMessagesClientOptions): AdminMessagesClient => ({
  listMessages: (query) => {
    const params = new URLSearchParams();
    if (query.state !== undefined) params.set('state', query.state);
    if (query.cursor !== undefined && query.cursor !== '') params.set('cursor', query.cursor);
    const search = params.toString();
    return http.request<AdminMessagesPage>(
      `/api/admin/messages${search === '' ? '' : `?${search}`}`,
      { method: 'GET' },
    );
  },
  markHandled: (id) =>
    http.request<HandledMessage>(`/api/admin/messages/${encodeURIComponent(id)}/handled`, {
      method: 'POST',
      body: {},
    }),
});
