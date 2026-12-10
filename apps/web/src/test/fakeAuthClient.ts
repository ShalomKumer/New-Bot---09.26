import { vi } from 'vitest';
import type { AuthClient, Device, User } from '../api/authClient.js';
import { ApiError } from '../api/authClient.js';

export const sampleUser = (overrides: Partial<User> = {}): User => ({
  id: 'user-1',
  email: 'dana@example.com',
  displayName: 'דנה',
  role: 'user',
  status: 'active',
  emailVerified: false,
  twoFactorEnabled: false,
  hideAmounts: false,
  legalPending: [],
  createdAt: '2026-09-18T10:00:00.000Z',
  ...overrides,
});

export const sampleDevice = (overrides: Partial<Device> = {}): Device => ({
  id: '11111111-1111-4111-8111-111111111111',
  current: false,
  browser: 'Chrome',
  os: 'Windows',
  ip: '203.0.113.7',
  lastActiveAt: '2026-10-12T08:00:00.000Z',
  ...overrides,
});

export const unauthorized = (): ApiError => new ApiError(401, 'UNAUTHORIZED', 'Not signed in');

export interface FakeAuthClient extends AuthClient {
  readonly register: ReturnType<typeof vi.fn<AuthClient['register']>>;
  readonly claimAddress: ReturnType<typeof vi.fn<AuthClient['claimAddress']>>;
  readonly acceptLegal: ReturnType<typeof vi.fn<AuthClient['acceptLegal']>>;
  readonly login: ReturnType<typeof vi.fn<AuthClient['login']>>;
  readonly verifyTwoFactor: ReturnType<typeof vi.fn<AuthClient['verifyTwoFactor']>>;
  readonly logout: ReturnType<typeof vi.fn<AuthClient['logout']>>;
  readonly me: ReturnType<typeof vi.fn<AuthClient['me']>>;
  readonly verifyEmail: ReturnType<typeof vi.fn<AuthClient['verifyEmail']>>;
  readonly resendVerification: ReturnType<typeof vi.fn<AuthClient['resendVerification']>>;
  readonly correctEmail: ReturnType<typeof vi.fn<AuthClient['correctEmail']>>;
  readonly requestPasswordReset: ReturnType<typeof vi.fn<AuthClient['requestPasswordReset']>>;
  readonly resetPassword: ReturnType<typeof vi.fn<AuthClient['resetPassword']>>;
  readonly undoEmailChange: ReturnType<typeof vi.fn<AuthClient['undoEmailChange']>>;
  readonly account: ReturnType<typeof vi.fn<AuthClient['account']>>;
  readonly updateDisplayName: ReturnType<typeof vi.fn<AuthClient['updateDisplayName']>>;
  readonly setPreferences: ReturnType<typeof vi.fn<AuthClient['setPreferences']>>;
  readonly changePassword: ReturnType<typeof vi.fn<AuthClient['changePassword']>>;
  readonly requestEmailChange: ReturnType<typeof vi.fn<AuthClient['requestEmailChange']>>;
  readonly confirmEmailChange: ReturnType<typeof vi.fn<AuthClient['confirmEmailChange']>>;
  readonly requestDataExport: ReturnType<typeof vi.fn<AuthClient['requestDataExport']>>;
  readonly downloadDataExport: ReturnType<typeof vi.fn<AuthClient['downloadDataExport']>>;
  readonly requestAccountDeletion: ReturnType<typeof vi.fn<AuthClient['requestAccountDeletion']>>;
  readonly confirmAccountDeletion: ReturnType<typeof vi.fn<AuthClient['confirmAccountDeletion']>>;
  readonly addPassword: ReturnType<typeof vi.fn<AuthClient['addPassword']>>;
  readonly startTwoFactorSetup: ReturnType<typeof vi.fn<AuthClient['startTwoFactorSetup']>>;
  readonly enableTwoFactor: ReturnType<typeof vi.fn<AuthClient['enableTwoFactor']>>;
  readonly regenerateBackupCodes: ReturnType<typeof vi.fn<AuthClient['regenerateBackupCodes']>>;
  readonly disableTwoFactor: ReturnType<typeof vi.fn<AuthClient['disableTwoFactor']>>;
  readonly signOutOthers: ReturnType<typeof vi.fn<AuthClient['signOutOthers']>>;
  readonly listDevices: ReturnType<typeof vi.fn<AuthClient['listDevices']>>;
  readonly endDevice: ReturnType<typeof vi.fn<AuthClient['endDevice']>>;
}

/** Starts signed out; every method is a spy tests can re-program. */
export const createFakeAuthClient = (): FakeAuthClient => ({
  googleSignInUrl: 'https://api.test/api/auth/google',
  googleAddPasswordUrl: 'https://api.test/api/auth/google/add-password',
  register: vi.fn<AuthClient['register']>(),
  claimAddress: vi.fn<AuthClient['claimAddress']>(),
  acceptLegal: vi.fn<AuthClient['acceptLegal']>(),
  login: vi.fn<AuthClient['login']>(),
  verifyTwoFactor: vi.fn<AuthClient['verifyTwoFactor']>(),
  logout: vi.fn<AuthClient['logout']>().mockResolvedValue(undefined),
  me: vi.fn<AuthClient['me']>().mockRejectedValue(unauthorized()),
  verifyEmail: vi.fn<AuthClient['verifyEmail']>(),
  resendVerification: vi.fn<AuthClient['resendVerification']>().mockResolvedValue(undefined),
  correctEmail: vi.fn<AuthClient['correctEmail']>(),
  requestPasswordReset: vi.fn<AuthClient['requestPasswordReset']>().mockResolvedValue(undefined),
  resetPassword: vi.fn<AuthClient['resetPassword']>().mockResolvedValue(undefined),
  undoEmailChange: vi.fn<AuthClient['undoEmailChange']>().mockResolvedValue(undefined),
  account: vi.fn<AuthClient['account']>().mockResolvedValue({
    user: sampleUser(),
    signIn: { password: true, google: false },
    backupCodesLeft: null,
    pendingEmail: null,
  }),
  updateDisplayName: vi.fn<AuthClient['updateDisplayName']>(),
  setPreferences: vi.fn<AuthClient['setPreferences']>(),
  changePassword: vi.fn<AuthClient['changePassword']>().mockResolvedValue(undefined),
  requestEmailChange: vi.fn<AuthClient['requestEmailChange']>(),
  confirmEmailChange: vi.fn<AuthClient['confirmEmailChange']>(),
  requestDataExport: vi.fn<AuthClient['requestDataExport']>(),
  downloadDataExport: vi.fn<AuthClient['downloadDataExport']>(),
  requestAccountDeletion: vi.fn<AuthClient['requestAccountDeletion']>(),
  confirmAccountDeletion: vi.fn<AuthClient['confirmAccountDeletion']>(),
  addPassword: vi.fn<AuthClient['addPassword']>().mockResolvedValue(undefined),
  startTwoFactorSetup: vi.fn<AuthClient['startTwoFactorSetup']>(),
  enableTwoFactor: vi.fn<AuthClient['enableTwoFactor']>(),
  regenerateBackupCodes: vi.fn<AuthClient['regenerateBackupCodes']>(),
  disableTwoFactor: vi.fn<AuthClient['disableTwoFactor']>(),
  signOutOthers: vi.fn<AuthClient['signOutOthers']>().mockResolvedValue(undefined),
  listDevices: vi.fn<AuthClient['listDevices']>().mockResolvedValue([]),
  endDevice: vi.fn<AuthClient['endDevice']>().mockResolvedValue(undefined),
});
