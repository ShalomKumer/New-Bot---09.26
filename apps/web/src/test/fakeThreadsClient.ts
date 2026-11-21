import { vi } from 'vitest';
import type {
  PersonReply,
  PersonThread,
  PersonThreadRow,
  PersonThreadsPage,
  ThreadEntry,
  ThreadsClient,
} from '../api/threadsClient.js';

/** One line of a conversation. */
export const sampleEntry = (overrides: Partial<ThreadEntry> = {}): ThreadEntry => ({
  by: 'person',
  text: 'לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות',
  at: '2026-11-10T09:30:00.000Z',
  ...overrides,
});

/** A conversation that waits for the support: the person's own message is the only one. */
export const sampleThreadRow = (overrides: Partial<PersonThreadRow> = {}): PersonThreadRow => ({
  id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  topic: 'account',
  at: '2026-11-10T09:30:00.000Z',
  lastAt: '2026-11-10T09:30:00.000Z',
  lastBy: 'person',
  last: 'לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות',
  state: 'open',
  newToPerson: false,
  ...overrides,
});

export const sampleThreadsPage = (
  threads: readonly PersonThreadRow[] = [sampleThreadRow()],
  nextCursor: string | null = null,
): PersonThreadsPage => ({ threads, nextCursor });

/** The whole conversation behind a row: the first message, and the support's answer when the row says it wrote last. */
export const sampleThread = (overrides: Partial<PersonThread> = {}): PersonThread => ({
  id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  topic: 'account',
  at: '2026-11-10T09:30:00.000Z',
  lastAt: '2026-11-10T09:30:00.000Z',
  state: 'open',
  newToPerson: false,
  messages: [sampleEntry()],
  ...overrides,
});

export interface FakeThreadsClient extends ThreadsClient {
  readonly listThreads: ReturnType<typeof vi.fn<ThreadsClient['listThreads']>>;
  readonly thread: ReturnType<typeof vi.fn<ThreadsClient['thread']>>;
  readonly reply: ReturnType<typeof vi.fn<ThreadsClient['reply']>>;
  readonly markRead: ReturnType<typeof vi.fn<ThreadsClient['markRead']>>;
  readonly newCount: ReturnType<typeof vi.fn<ThreadsClient['newCount']>>;
}

/** A client whose person has one waiting conversation, and whose replies are stored, unless a test says otherwise. */
export const createFakeThreadsClient = (
  overrides: Partial<ThreadsClient> = {},
): FakeThreadsClient => ({
  listThreads: vi.fn<ThreadsClient['listThreads']>(
    overrides.listThreads ?? (() => Promise.resolve(sampleThreadsPage())),
  ),
  thread: vi.fn<ThreadsClient['thread']>(
    overrides.thread ?? ((id) => Promise.resolve(sampleThread({ id }))),
  ),
  reply: vi.fn<ThreadsClient['reply']>(
    overrides.reply ??
      ((_id, text): Promise<PersonReply> =>
        Promise.resolve({
          message: sampleEntry({ by: 'person', text, at: '2026-11-10T10:00:00.000Z' }),
          state: 'open',
          reopened: false,
        })),
  ),
  markRead: vi.fn<ThreadsClient['markRead']>(overrides.markRead ?? (() => Promise.resolve())),
  newCount: vi.fn<ThreadsClient['newCount']>(overrides.newCount ?? (() => Promise.resolve(0))),
});
