import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '../api/authClient.js';
import { isClaimSent, isTwoFactorRequired } from '../api/authClient.js';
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
} from '../api/authClient.js';
import type { LegalAcceptance } from '@app/shared';

export interface AuthContextValue {
  readonly user: User | null;
  /** True until the first session check has answered; routes must not redirect before that. */
  readonly loading: boolean;
  readonly googleSignInUrl: string;
  readonly googleAddPasswordUrl: string;
  /** The user it returns is the one in `user` from then on; `{ claimSent: true }` signs nobody in. */
  readonly register: (input: RegisterInput) => Promise<RegisterResult>;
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
  readonly logout: () => Promise<void>;
  readonly verifyEmail: (token: string) => Promise<User>;
  readonly resendVerification: () => Promise<void>;
  readonly correctEmail: (email: string, currentPassword: string) => Promise<User>;
  readonly requestPasswordReset: (email: string) => Promise<void>;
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
  /** The session is over (the account is gone): show the site as a visitor sees it. */
  readonly forgetSession: () => void;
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

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export interface AuthProviderProps {
  readonly client: AuthClient;
  readonly children: ReactNode;
}

export const AuthProvider = ({ client, children }: AuthProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    client
      .me()
      .then((current) => {
        if (!cancelled) setUser(current);
      })
      .catch(() => {
        // Signed out, or the API is unreachable: either way there is no session to show.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [client]);

  const [sessionEpoch, setSessionEpoch] = useState(0);

  const value = useMemo<AuthContextValue>(() => {
    // The API says the session is gone; keep showing a signed-in user and every
    // next click would fail the same way.
    const forgetUserOn401 = async <T,>(action: Promise<T>): Promise<T> => {
      try {
        return await action;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) setUser(null);
        throw error;
      }
    };

    const adopt = (signedIn: User): User => {
      setUser(signedIn);
      return signedIn;
    };

    /** A call that ended the account's other sign-ins and gave this browser a new one succeeded. */
    const sessionRenewed = <T,>(result: T): T => {
      setSessionEpoch((current) => current + 1);
      return result;
    };

    return {
      user,
      loading,
      googleSignInUrl: client.googleSignInUrl,
      googleAddPasswordUrl: client.googleAddPasswordUrl,
      register: (input) =>
        client.register(input).then((result) => (isClaimSent(result) ? result : adopt(result))),
      claimAddress: (input) => client.claimAddress(input).then(adopt),
      acceptLegal: (legal) => forgetUserOn401(client.acceptLegal(legal)).then(adopt),
      refreshUser: async () => {
        try {
          return adopt(await client.me());
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) setUser(null);
          // Anything else: the old state stays, and the caller is told it could not ask.
          return null;
        }
      },
      login: (input) =>
        client
          .login(input)
          .then((result) => (isTwoFactorRequired(result) ? result : adopt(result))),
      verifyTwoFactor: (code) => client.verifyTwoFactor(code).then(adopt),
      logout: async () => {
        try {
          await client.logout();
        } finally {
          setUser(null);
        }
      },
      verifyEmail: (token) => forgetUserOn401(client.verifyEmail(token)).then(adopt),
      resendVerification: () => forgetUserOn401(client.resendVerification()),
      correctEmail: (email, currentPassword) =>
        forgetUserOn401(client.correctEmail(email, currentPassword)).then(adopt),
      // Public calls: a 401 here says nothing about the session, so nothing is forgotten.
      requestPasswordReset: (email) => client.requestPasswordReset(email),
      resetPassword: (...args) => client.resetPassword(...args),
      undoEmailChange: (...args) => client.undoEmailChange(...args),
      account: () => forgetUserOn401(client.account()),
      updateDisplayName: (displayName) =>
        forgetUserOn401(client.updateDisplayName(displayName)).then(adopt),
      changePassword: (...args) =>
        forgetUserOn401(client.changePassword(...args)).then(sessionRenewed),
      requestEmailChange: (...args) => forgetUserOn401(client.requestEmailChange(...args)),
      confirmEmailChange: (token) => forgetUserOn401(client.confirmEmailChange(token)).then(adopt),
      requestDataExport: (...args) => forgetUserOn401(client.requestDataExport(...args)),
      downloadDataExport: (token) => forgetUserOn401(client.downloadDataExport(token)),
      requestAccountDeletion: (...args) => forgetUserOn401(client.requestAccountDeletion(...args)),
      confirmAccountDeletion: (token) => forgetUserOn401(client.confirmAccountDeletion(token)),
      forgetSession: () => setUser(null),
      addPassword: (newPassword) =>
        forgetUserOn401(client.addPassword(newPassword)).then(sessionRenewed),
      startTwoFactorSetup: (currentPassword) =>
        forgetUserOn401(client.startTwoFactorSetup(currentPassword)),
      enableTwoFactor: (code) =>
        forgetUserOn401(client.enableTwoFactor(code)).then(({ user: enabled, backupCodes }) => {
          adopt(enabled);
          return sessionRenewed(backupCodes);
        }),
      regenerateBackupCodes: (currentPassword, code) =>
        forgetUserOn401(client.regenerateBackupCodes(currentPassword, code)),
      disableTwoFactor: (currentPassword, code) =>
        forgetUserOn401(client.disableTwoFactor(currentPassword, code)).then((disabled) =>
          sessionRenewed(adopt(disabled)),
        ),
      signOutOthers: () => forgetUserOn401(client.signOutOthers()).then(sessionRenewed),
      sessionEpoch,
      listDevices: () => forgetUserOn401(client.listDevices()),
      endDevice: (id) => forgetUserOn401(client.endDevice(id)),
    };
  }, [client, user, loading, sessionEpoch]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
