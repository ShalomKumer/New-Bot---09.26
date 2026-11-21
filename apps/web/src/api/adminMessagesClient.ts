import type { ThreadAuthor } from '@app/shared';
import type { HttpClient } from './http.js';
import type { ThreadEntry } from './threadsClient.js';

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
  /** When the last message of the conversation was written (`at` while the first message is the only one). */
  readonly lastAt: string;
  /** Who wrote the last reply; `null` while there is none, and the first message is the person's. */
  readonly lastReplyBy: ThreadAuthor | null;
  /** When the person wrote into a closed conversation, which opened it again; `null` if it was never reopened. */
  readonly reopenedAt: string | null;
  readonly from: AdminMessageSender;
}

/** One message with its conversation: the person's first message is `message`, and `messages` are the replies in the order written. */
export interface AdminThread extends AdminMessage {
  readonly messages: readonly ThreadEntry[];
}

/** What the operator is told once their reply is stored: the line as it is now, and that the conversation is open. */
export interface SupportReply {
  readonly message: ThreadEntry;
  readonly state: 'open';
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

/**
 * The operator's inbox. Its two writes are the support's reply in a conversation and marking a message handled; nothing here changes a
 * person. Opening a conversation (`thread`) is a look that the API records before it answers, and `waitingCount` is the bar's number.
 */
export interface AdminMessagesClient {
  listMessages(query: ListAdminMessagesQuery): Promise<AdminMessagesPage>;
  markHandled(id: string): Promise<HandledMessage>;
  /** One message with its conversation. A visitor's or a deleted account's has none to write in. */
  thread(id: string): Promise<AdminThread>;
  /** The support's reply, recorded in the security log BEFORE it is stored: a reply that cannot be recorded is not sent. */
  reply(id: string, text: string): Promise<SupportReply>;
  /** How many open conversations wait for the support (the person wrote last): the number in the bar. */
  waitingCount(): Promise<number>;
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
  thread: (id) =>
    http.request<AdminThread>(`/api/admin/messages/${encodeURIComponent(id)}`, { method: 'GET' }),
  reply: (id, text) =>
    http.request<SupportReply>(`/api/admin/messages/${encodeURIComponent(id)}/replies`, {
      method: 'POST',
      body: { text },
    }),
  waitingCount: async () =>
    (await http.request<{ count: number }>('/api/admin/messages/waiting', { method: 'GET' })).count,
});
