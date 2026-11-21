import type { ContactTopic, ThreadAuthor, ThreadState } from '@app/shared';
import type { HttpClient } from './http.js';

/** One line of a conversation: who wrote it (never a name - the support is the support), what, and when. */
export interface ThreadEntry {
  readonly by: ThreadAuthor;
  readonly text: string;
  readonly at: string;
}

/** One conversation in the person's list: the topic, the last line in full, and whether the support's answer is new to them. */
export interface PersonThreadRow {
  readonly id: string;
  readonly topic: ContactTopic;
  /** When the person opened it. */
  readonly at: string;
  /** When its last message was written. */
  readonly lastAt: string;
  readonly lastBy: ThreadAuthor;
  readonly last: string;
  readonly state: ThreadState;
  readonly newToPerson: boolean;
}

export interface PersonThreadsPage {
  readonly threads: readonly PersonThreadRow[];
  /** The cursor of the next page, or `null` on the last. */
  readonly nextCursor: string | null;
}

/** One of the person's conversations, all of it, in the order it was written. */
export interface PersonThread {
  readonly id: string;
  readonly topic: ContactTopic;
  readonly at: string;
  readonly lastAt: string;
  readonly state: ThreadState;
  readonly newToPerson: boolean;
  readonly messages: readonly ThreadEntry[];
}

/** What the person is told after their line is stored: the line as it is now, and whether it opened a closed conversation again. */
export interface PersonReply {
  readonly message: ThreadEntry;
  readonly state: 'open';
  readonly reopened: boolean;
}

export interface ListThreadsQuery {
  readonly cursor?: string;
}

/**
 * The person's side of the conversation with the support (`/api/contact/me/threads`): their own conversations and nothing of anyone
 * else's. Another person's id is "not found", the same as one that does not exist.
 */
export interface ThreadsClient {
  listThreads(query: ListThreadsQuery): Promise<PersonThreadsPage>;
  thread(id: string): Promise<PersonThread>;
  reply(id: string, text: string): Promise<PersonReply>;
  /** The person saw the conversation up to `lastAt`: no answer before it is new any more. */
  markRead(id: string, lastAt: string): Promise<void>;
  /** How many conversations hold an answer the person has not opened: the number in the bar. */
  newCount(): Promise<number>;
}

export interface ThreadsClientOptions {
  readonly http: HttpClient;
}

const BASE = '/api/contact/me/threads';

/** Builds the client of the person's conversations: each method is one call of the API. */
export const createThreadsClient = ({ http }: ThreadsClientOptions): ThreadsClient => ({
  listThreads: (query) => {
    const params = new URLSearchParams();
    if (query.cursor !== undefined && query.cursor !== '') params.set('cursor', query.cursor);
    const search = params.toString();
    return http.request<PersonThreadsPage>(`${BASE}${search === '' ? '' : `?${search}`}`, {
      method: 'GET',
    });
  },
  thread: (id) =>
    http.request<PersonThread>(`${BASE}/${encodeURIComponent(id)}`, { method: 'GET' }),
  reply: (id, text) =>
    http.request<PersonReply>(`${BASE}/${encodeURIComponent(id)}/replies`, {
      method: 'POST',
      body: { text },
    }),
  markRead: async (id, lastAt) => {
    await http.request<{ read: true }>(`${BASE}/${encodeURIComponent(id)}/read`, {
      method: 'POST',
      body: { lastAt },
    });
  },
  newCount: async () =>
    (await http.request<{ count: number }>(`${BASE}/new-count`, { method: 'GET' })).count,
});
