import { vi } from 'vitest';
import type { ContactClient } from '../api/contactClient.js';

export interface FakeContactClient extends ContactClient {
  readonly sendAsVisitor: ReturnType<typeof vi.fn<ContactClient['sendAsVisitor']>>;
  readonly sendAsAccount: ReturnType<typeof vi.fn<ContactClient['sendAsAccount']>>;
}

/** A client that accepts every message unless a test says otherwise. */
export const createFakeContactClient = (
  overrides: Partial<ContactClient> = {},
): FakeContactClient => ({
  sendAsVisitor: vi.fn<ContactClient['sendAsVisitor']>(
    overrides.sendAsVisitor ?? (() => Promise.resolve()),
  ),
  sendAsAccount: vi.fn<ContactClient['sendAsAccount']>(
    overrides.sendAsAccount ?? (() => Promise.resolve()),
  ),
});
