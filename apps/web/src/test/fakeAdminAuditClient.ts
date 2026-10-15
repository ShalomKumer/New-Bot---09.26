import { vi } from 'vitest';
import type { AdminAuditClient, AdminAuditEntry } from '../api/adminAuditClient.js';

export const sampleAuditEntry = (overrides: Partial<AdminAuditEntry> = {}): AdminAuditEntry => ({
  id: '507f1f77bcf86cd7994390a1',
  at: '2026-10-12T18:05:00.000Z',
  action: 'auth.login',
  outcome: 'success',
  actor: { id: '507f1f77bcf86cd799439011', email: 'dana@example.com' },
  target: null,
  ip: '203.0.113.9',
  browser: 'Chrome',
  os: 'Windows',
  reason: null,
  ...overrides,
});

export interface FakeAdminAuditClient extends AdminAuditClient {
  readonly listAudit: ReturnType<typeof vi.fn<AdminAuditClient['listAudit']>>;
}

/** A client that answers one empty page unless a test says otherwise. */
export const createFakeAdminAuditClient = (
  overrides: Partial<AdminAuditClient> = {},
): FakeAdminAuditClient => ({
  listAudit: vi.fn<AdminAuditClient['listAudit']>(
    overrides.listAudit ?? (() => Promise.resolve({ entries: [], nextCursor: null })),
  ),
});
