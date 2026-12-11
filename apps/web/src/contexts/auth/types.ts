import type { ReactNode } from 'react';
import type { LegalAcceptance } from '@app/shared';
import type {
  AccountSummary,
  AuthClient,
  ClaimAddressInput,
  Device,
  LoginInput,
  LoginResult,
  RegisterInput,
  RegisterResult,
  TwoFactorSetup,
  User,
} from '../../api/authClient.js';
import type { SessionSync } from '../../lib/sessionSync.js';

/** Everything the app can read from, and ask of, the signed-in session. */
export interface AuthContextValue {
  readonly user: User | null;
  /** True until the first session check has answered; routes must not redirect before that. */
  readonly loading: boolean;
  /**
   * The person signed out on purpose - here, or in another tab - and nobody has signed in since. A guarded
   * page then sends the visitor to the sign-in with nothing of where they were, instead of with the way
   * back: that way would lead the next person to the last one's page.
   */
  readonly signedOut: boolean;
  readonly googleSignInUrl: string;
  readonly googleAddPasswordUrl: string;
  /** The user it returns is the one in `user` from then on; `{ claimSent: true }` signs nobody in. */
  readonly register: (input: RegisterInput, proof?: string) => Promise<RegisterResult>;
  /** Takes over an address with the emailed link; the user it returns is the one in `user` from then on. */
  readonly claimAddress: (input: ClaimAddressInput) => Promise<User>;
  /** The user it returns (nothing left to accept) is the one in `user` from then on. */
  readonly acceptLegal: (legal: LegalAcceptance) => Promise<User>;
  /**
   * Asks the API who is signed in, again. For when it answered something that says the state here is
   * stale (a document changed while the page was open): the guards then read the fresh `user`.
   * Resolves with that user, or `null` when it could not be asked (or the session is gone).
   */
  readonly refreshUser: () => Promise<User | null>;
  /** The user when signed in; `{ twoFactorRequired: true }` when a code is still owed. */
  readonly login: (input: LoginInput) => Promise<LoginResult>;
  readonly verifyTwoFactor: (code: string) => Promise<User>;
  /** Resolves once the API has ended the sign-in; rejects - and keeps `user` - when it could not. */
  readonly logout: () => Promise<void>;
  readonly verifyEmail: (token: string) => Promise<User>;
  readonly resendVerification: () => Promise<void>;
  readonly correctEmail: (email: string, currentPassword: string) => Promise<User>;
  readonly requestPasswordReset: (email: string, proof?: string) => Promise<void>;
  readonly resetPassword: (
    token: string,
    password: string,
    twoFactorCode?: string,
  ) => Promise<void>;
  readonly undoEmailChange: (
    token: string,
    password: string,
    twoFactorCode?: string,
  ) => Promise<void>;
  readonly account: () => Promise<AccountSummary>;
  /** The new name is also the one in `user` from then on. */
  readonly updateDisplayName: (displayName: string) => Promise<User>;
  /** Saves the eye button's choice on the account (the amounts of money hidden or not); the person it answers with is adopted. */
  readonly setHideAmounts: (hide: boolean) => Promise<User>;
  readonly changePassword: (
    currentPassword: string,
    newPassword: string,
    twoFactorCode?: string,
  ) => Promise<void>;
  /** Resolves with the address the confirmation link went to. The account's own address is unchanged until the link is opened. */
  readonly requestEmailChange: (
    newEmail: string,
    currentPassword: string,
    twoFactorCode?: string,
  ) => Promise<string>;
  /** The user it returns (the new address) is the one in `user` from then on. */
  readonly confirmEmailChange: (token: string) => Promise<User>;
  /** Resolves with the address the download link went to. Nothing about the account changes. */
  readonly requestDataExport: (twoFactorCode?: string) => Promise<string>;
  /** Resolves with the text of the file: the link works once. */
  readonly downloadDataExport: (token: string) => Promise<string>;
  readonly requestAccountDeletion: (twoFactorCode?: string) => Promise<string>;
  /**
   * Deletes the account. The signed-in user is NOT forgotten here: the page that asked is under a guard
   * that would send a visitor to sign in, so it moves on first and the page it lands on calls `forgetSession`.
   */
  readonly confirmAccountDeletion: (token: string) => Promise<void>;
  /**
   * The session is over (the account is gone): show the site as a visitor sees it, and build the page again.
   * `keepPage` is for a page that ended the session itself and is about to say so (a password reset): it
   * holds nothing but what its own visitor typed in this visit, and building it again would put its form back.
   */
  readonly forgetSession: (options?: { readonly keepPage?: boolean }) => void;
  readonly addPassword: (newPassword: string) => Promise<void>;
  readonly startTwoFactorSetup: (currentPassword: string) => Promise<TwoFactorSetup>;
  /** The user it returns (two-factor on) is the one in `user` from then on; the codes are for the page to show once. */
  readonly enableTwoFactor: (code: string) => Promise<readonly string[]>;
  readonly regenerateBackupCodes: (
    currentPassword: string,
    code: string,
  ) => Promise<readonly string[]>;
  readonly disableTwoFactor: (currentPassword: string, code: string) => Promise<User>;
  readonly signOutOthers: () => Promise<void>;
  /**
   * Counts the changes that end every other sign-in of the account and give THIS browser a new one (a password
   * changed or added, two-factor turned on or off, "sign out all others"). What was loaded about the account's
   * sign-ins before it is out of date - the devices card asks again when it moves.
   */
  readonly sessionEpoch: number;
  readonly listDevices: () => Promise<readonly Device[]>;
  readonly endDevice: (id: string) => Promise<void>;
}

export interface AuthProviderProps {
  readonly client: AuthClient;
  readonly children: ReactNode;
  /**
   * Reaches the other open tabs of this browser, so a sign-in or a sign-out here is seen there at once
   * (iron rule S9). Nobody by default: the tests, and a browser without `BroadcastChannel`.
   */
  readonly sync?: SessionSync | undefined;
}
