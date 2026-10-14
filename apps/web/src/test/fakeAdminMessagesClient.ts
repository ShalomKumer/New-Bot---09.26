import { vi } from 'vitest';
import type {
  AdminMessage,
  AdminMessagesClient,
  AdminMessagesPage,
} from '../api/adminMessagesClient.js';

/** An open message from a visitor who typed an address. */
export const sampleMessage = (overrides: Partial<AdminMessage> = {}): AdminMessage => ({
  id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  at: '2026-10-12T09:30:00.000Z',
  topic: 'account',
  message: 'לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות',
  state: 'open',
  handledAt: null,
  from: { kind: 'visitor', email: 'dana@example.com' },
  ...overrides,
});

export const sampleMessagesPage = (
  messages: readonly AdminMessage[] = [sampleMessage()],
  nextCursor: string | null = null,
): AdminMessagesPage => ({ messages, nextCursor });

export interface FakeAdminMessagesClient extends AdminMessagesClient {
  readonly listMessages: ReturnType<typeof vi.fn<AdminMessagesClient['listMessages']>>;
  readonly markHandled: ReturnType<typeof vi.fn<AdminMessagesClient['markHandled']>>;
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
});
