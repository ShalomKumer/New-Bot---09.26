import { vi } from 'vitest';
import type {
  AdminBotRow,
  AdminConsentRow,
  AdminEventRow,
  AdminUserDetail,
  AdminUsersClient,
  AdminUserSummary,
} from '../api/adminUsersClient.js';

export const sampleAdminUser = (overrides: Partial<AdminUserSummary> = {}): AdminUserSummary => ({
  id: '507f1f77bcf86cd799439011',
  email: 'dana@example.com',
  displayName: 'דנה כהן',
  role: 'user',
  status: 'active',
  emailVerified: true,
  twoFactorEnabled: false,
  signIn: { password: true, google: false },
  termsVersion: '2026-10-10',
  privacyVersion: '2026-10-10',
  legalCurrent: true,
  botCount: 0,
  createdAt: '2026-10-01T09:30:00.000Z',
  lastLoginAt: '2026-10-12T18:05:00.000Z',
  ...overrides,
});

export const sampleAdminConsent = (overrides: Partial<AdminConsentRow> = {}): AdminConsentRow => ({
  document: 'terms',
  version: '2026-10-10',
  via: 'register',
  exchange: null,
  at: '2026-10-01T09:30:00.000Z',
  ...overrides,
});

export const sampleAdminBot = (overrides: Partial<AdminBotRow> = {}): AdminBotRow => ({
  id: 'conn-1',
  strategyName: 'BTC 1D · אסטרטגיה 1',
  exchange: 'binance',
  accountLabel: 'חשבון בוט BTC',
  status: 'active',
  pauseReason: null,
  accountUsable: true,
  lastTradeAt: null,
  createdAt: '2026-10-02T10:00:00.000Z',
  ...overrides,
});

export const sampleAdminEvent = (overrides: Partial<AdminEventRow> = {}): AdminEventRow => ({
  action: 'auth.login',
  outcome: 'success',
  ip: '203.0.113.9',
  browser: 'Chrome',
  os: 'Windows',
  reason: null,
  at: '2026-10-12T18:05:00.000Z',
  ...overrides,
});

export const sampleAdminUserDetail = (
  overrides: Partial<AdminUserDetail> = {},
): AdminUserDetail => ({
  user: sampleAdminUser(),
  consents: [],
  bots: [],
  events: [],
  truncated: { consents: false, bots: false, events: false },
  ...overrides,
});

export interface FakeAdminUsersClient extends AdminUsersClient {
  readonly listUsers: ReturnType<typeof vi.fn<AdminUsersClient['listUsers']>>;
  readonly getUser: ReturnType<typeof vi.fn<AdminUsersClient['getUser']>>;
}

/** A client that answers one empty page and one empty person unless a test says otherwise. */
export const createFakeAdminUsersClient = (
  overrides: Partial<AdminUsersClient> = {},
): FakeAdminUsersClient => ({
  listUsers: vi.fn<AdminUsersClient['listUsers']>(
    overrides.listUsers ?? (() => Promise.resolve({ users: [], nextCursor: null })),
  ),
  getUser: vi.fn<AdminUsersClient['getUser']>(
    overrides.getUser ?? (() => Promise.resolve(sampleAdminUserDetail())),
  ),
});
