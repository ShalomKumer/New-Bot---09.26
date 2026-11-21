import { vi } from 'vitest';
import type {
  AdminMessage,
  AdminMessagesClient,
  AdminMessagesPage,
  AdminThread,
  SupportReply,
} from '../api/adminMessagesClient.js';

/** An open message from a visitor who typed an address. */
export const sampleMessage = (overrides: Partial<AdminMessage> = {}): AdminMessage => ({
  id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  at: '2026-10-12T09:30:00.000Z',
  topic: 'account',
  message: 'לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות',
  state: 'open',
  handledAt: null,
  lastAt: '2026-10-12T09:30:00.000Z',
  lastReplyBy: null,
  reopenedAt: null,
  from: { kind: 'visitor', email: 'dana@example.com' },
  ...overrides,
});

/** An open message from an account, with its conversation: the person's first message is the only line until a test adds more. */
export const sampleAdminThread = (overrides: Partial<AdminThread> = {}): AdminThread => ({
  ...sampleMessage({
    from: { kind: 'account', userId: 'u1', email: 'dana@example.com', emailVerified: true },
  }),
  messages: [],
  ...overrides,
});

export const sampleMessagesPage = (
  messages: readonly AdminMessage[] = [sampleMessage()],
  nextCursor: string | null = null,
): AdminMessagesPage => ({ messages, nextCursor });

export interface FakeAdminMessagesClient extends AdminMessagesClient {
  readonly listMessages: ReturnType<typeof vi.fn<AdminMessagesClient['listMessages']>>;
  readonly markHandled: ReturnType<typeof vi.fn<AdminMessagesClient['markHandled']>>;
  readonly thread: ReturnType<typeof vi.fn<AdminMessagesClient['thread']>>;
  readonly reply: ReturnType<typeof vi.fn<AdminMessagesClient['reply']>>;
  readonly waitingCount: ReturnType<typeof vi.fn<AdminMessagesClient['waitingCount']>>;
}

/** A client whose inbox holds one open message, and that marks anything handled, unless a test says otherwise. */
export const createFakeAdminMessagesClient = (
  overrides: Partial<AdminMessagesClient> = {},
): FakeAdminMessagesClient => ({
  listMessages: vi.fn<AdminMessagesClient['listMessages']>(
    overrides.listMessages ?? (() => Promise.resolve(sampleMessagesPage())),
  ),
  markHandled: vi.fn<AdminMessagesClient['markHandled']>(
    overrides.markHandled ??
      ((id) => Promise.resolve({ id, state: 'handled', handledAt: '2026-10-14T12:00:00.000Z' })),
  ),
  thread: vi.fn<AdminMessagesClient['thread']>(
    overrides.thread ?? ((id) => Promise.resolve(sampleAdminThread({ id }))),
  ),
  reply: vi.fn<AdminMessagesClient['reply']>(
    overrides.reply ??
      ((_id, text): Promise<SupportReply> =>
        Promise.resolve({
          message: { by: 'support', text, at: '2026-10-14T12:00:00.000Z' },
          state: 'open',
        })),
  ),
  waitingCount: vi.fn<AdminMessagesClient['waitingCount']>(
    overrides.waitingCount ?? (() => Promise.resolve(0)),
  ),
});
