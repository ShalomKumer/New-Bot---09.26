import { vi } from 'vitest';
import type { AdminConsentsClient, AdminConsentsReport } from '../api/adminConsentsClient.js';

const NO_BOTS = { total: 0, current: 0, older: 0, none: 0 };

/** A report for a small, ordinary day: ten accounts, two of them closed until they accept. */
export const sampleConsentsReport = (
  overrides: Partial<AdminConsentsReport> = {},
): AdminConsentsReport => ({
  current: { terms: '2026-10-10', privacy: '2026-10-10', risk: '2026-10-10' },
  accounts: { total: 10, open: 8, closed: 2 },
  documents: {
    terms: {
      accepted: 8,
      older: 1,
      never: 1,
      versions: [
        { version: '2026-10-10', count: 8 },
        { version: '2026-01-01', count: 1 },
      ],
    },
    privacy: {
      accepted: 9,
      older: 0,
      never: 1,
      versions: [{ version: '2026-10-10', count: 9 }],
    },
  },
  bots: {
    all: { total: 5, current: 3, older: 1, none: 1 },
    running: { total: 4, current: 3, older: 1, none: 0 },
  },
  evidence: { accountsWithoutProof: 0 },
  ...overrides,
});

export const emptyBots = () => ({ all: { ...NO_BOTS }, running: { ...NO_BOTS } });

export interface FakeAdminConsentsClient extends AdminConsentsClient {
  readonly getReport: ReturnType<typeof vi.fn<AdminConsentsClient['getReport']>>;
}

/** A client that answers an ordinary report unless a test says otherwise. */
export const createFakeAdminConsentsClient = (
  overrides: Partial<AdminConsentsClient> = {},
): FakeAdminConsentsClient => ({
  getReport: vi.fn<AdminConsentsClient['getReport']>(
    overrides.getReport ?? (() => Promise.resolve(sampleConsentsReport())),
  ),
});
