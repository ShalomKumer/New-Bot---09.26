import { useMemo } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { ApiError, isClaimSent, isTwoFactorRequired } from '../../api/authClient.js';
import type { AuthClient, User } from '../../api/authClient.js';
import type { SessionSync } from '../../lib/sessionSync.js';
import type { AuthContextValue } from './types.js';

/** What the actions need from the provider: the client, the state they read, and the ways to change it. */
export interface AuthActionsDependencies {
  readonly client: AuthClient;
  readonly user: User | null;
  readonly loading: boolean;
  readonly signedOut: boolean;
  readonly sessionEpoch: number;
  /** Counts what this tab does to `user`: an answer to a request sent before such a change is out of date. */
  readonly changes: RefObject<number>;
  /** Makes `user` this person (or nobody); counts as a change made by this tab. */
  readonly put: (next: User | null) => void;
  /** A person left on purpose: the guards will not hand the next one a way back. */
  readonly leave: () => void;
  readonly sync: SessionSync;
  readonly setSessionEpoch: Dispatch<SetStateAction<number>>;
  readonly setKeepPage: Dispatch<SetStateAction<boolean>>;
}

/**
 * The value the context gives: the session state and the actions on it, memoised as the provider did. Every call
 * that changes who is signed in goes through `put`, `leave` or `forgetUserOn401` (iron rule S9), and a sign-out is
 * announced to the other tabs only after the API ended the sign-in.
 */
export const useAuthActions = ({
  client,
  user,
  loading,
  signedOut,
  sessionEpoch,
  changes,
  put,
  leave,
  sync,
  setSessionEpoch,
  setKeepPage,
}: AuthActionsDependencies): AuthContextValue =>
  useMemo<AuthContextValue>(() => {
    // The API says the session is gone; keep showing a signed-in user and every
    // next click would fail the same way.
    // Only if the user is still the one the request was made for: a slow 401 that belongs to the person who
    // left must not sign out the one who has come since.
    const forgetUserOn401 = async <T>(action: Promise<T>): Promise<T> => {
      const started = changes.current;
      try {
        return await action;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401 && changes.current === started) {
          put(null);
        }
        throw error;
      }
    };

    const adopt = (current: User): User => {
      put(current);
      return current;
    };

    /** A person has just signed in here: the other tabs ask the API who. */
    const signedInAs = (current: User): User => {
      adopt(current);
      sync.announce('signed-in');
      return current;
    };

    /** A call that ended the account's other sign-ins and gave this browser a new one succeeded. */
    const sessionRenewed = <T>(result: T): T => {
      setSessionEpoch((current) => current + 1);
      return result;
    };

    return {
      user,
      loading,
      signedOut,
      googleSignInUrl: client.googleSignInUrl,
      googleAddPasswordUrl: client.googleAddPasswordUrl,
      register: (input, proof) =>
        client
          .register(input, proof)
          .then((result) => (isClaimSent(result) ? result : signedInAs(result))),
      claimAddress: (input) => client.claimAddress(input).then(signedInAs),
      acceptLegal: (legal) => forgetUserOn401(client.acceptLegal(legal)).then(adopt),
      refreshUser: async () => {
        const started = changes.current;
        try {
          return adopt(await client.me());
        } catch (error) {
          if (error instanceof ApiError && error.status === 401 && changes.current === started) {
            put(null);
          }
          // Anything else: the old state stays, and the caller is told it could not ask.
          return null;
        }
      },
      login: (input) =>
        client
          .login(input)
          .then((result) => (isTwoFactorRequired(result) ? result : signedInAs(result))),
      verifyTwoFactor: (code) => client.verifyTwoFactor(code).then(signedInAs),
      // Only the API's answer ends the sign-in here. A sign-out that failed (no network, a 5xx, the limiter)
      // left the cookies where they were: showing the visitor's page would be a lie, and the next person to
      // sit down would find the account open (iron rule S9). It throws; the caller says so and the user stays.
      logout: async () => {
        await client.logout();
        leave();
        sync.announce('signed-out');
      },
      verifyEmail: (token) => forgetUserOn401(client.verifyEmail(token)).then(adopt),
      resendVerification: () => forgetUserOn401(client.resendVerification()),
      correctEmail: (email, currentPassword) =>
        forgetUserOn401(client.correctEmail(email, currentPassword)).then(adopt),
      // Public calls: a 401 here says nothing about the session, so nothing is forgotten.
      requestPasswordReset: (email, proof) => client.requestPasswordReset(email, proof),
      resetPassword: (...args) => client.resetPassword(...args),
      undoEmailChange: (...args) => client.undoEmailChange(...args),
      account: () => forgetUserOn401(client.account()),
      updateDisplayName: (displayName) =>
        forgetUserOn401(client.updateDisplayName(displayName)).then(adopt),
      setHideAmounts: (hide) => forgetUserOn401(client.setPreferences(hide)).then(adopt),
      changePassword: (...args) =>
        forgetUserOn401(client.changePassword(...args)).then(sessionRenewed),
      requestEmailChange: (...args) => forgetUserOn401(client.requestEmailChange(...args)),
      confirmEmailChange: (token) => forgetUserOn401(client.confirmEmailChange(token)).then(adopt),
      requestDataExport: (...args) => forgetUserOn401(client.requestDataExport(...args)),
      downloadDataExport: (token) => forgetUserOn401(client.downloadDataExport(token)),
      requestAccountDeletion: (...args) => forgetUserOn401(client.requestAccountDeletion(...args)),
      confirmAccountDeletion: (token) => forgetUserOn401(client.confirmAccountDeletion(token)),
      forgetSession: (options) => {
        if (user === null) return;
        if (options?.keepPage === true) setKeepPage(true);
        put(null);
        sync.announce('signed-out');
      },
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
  }, [
    client,
    user,
    loading,
    signedOut,
    sessionEpoch,
    put,
    leave,
    sync,
    // Stable for the life of the provider (a ref and two state setters): listed because here they are parameters.
    changes,
    setSessionEpoch,
    setKeepPage,
  ]);
