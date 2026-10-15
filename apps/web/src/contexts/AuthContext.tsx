import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { focusPageHeading } from '../hooks/focusPageHeading.js';
import { noSessionSync, type SessionSync } from '../lib/sessionSync.js';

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
  /** Resolves once the API has ended the sign-in; rejects - and keeps `user` - when it could not. */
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

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export interface AuthProviderProps {
  readonly client: AuthClient;
  readonly children: ReactNode;
  /**
   * Reaches the other open tabs of this browser, so a sign-in or a sign-out here is seen there at once
   * (iron rule S9). Nobody by default: the tests, and a browser without `BroadcastChannel`.
   */
  readonly sync?: SessionSync | undefined;
}

/** A tab that comes back into view looks at the session again, but not more often than this. */
const LOOK_AGAIN_EVERY_MS = 10_000;

/**
 * Starts the page's content again from nothing. For after the person at the screen changed: a sign-out, or
 * another account, and the keyboard user whose control just vanished must not be left on the page's top.
 */
const FocusAfterRestart = () => {
  useEffect(() => {
    focusPageHeading();
  }, []);
  return null;
};

export const AuthProvider = ({ client, children, sync = noSessionSync }: AuthProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  // Every time the person changes, the whole page below is built again: nothing a form, a list or a request
  // in flight held about the one who left may be shown to - or sent for - the next (iron rule S9).
  const [generation, setGeneration] = useState(0);
  // Who the page was last built for: `undefined` until the first answer, then an id, or `null` for nobody.
  const [knownId, setKnownId] = useState<string | null | undefined>(undefined);
  // Counts what this tab does to `user`. A look at the session that was sent before such a change is
  // answered after it, and its answer is out of date: it is dropped instead of bringing the old person back.
  const changes = useRef(0);
  const lastLook = useRef(0);
  // The newest look at the session: an older one that is answered later is out of date, whatever it says.
  const lookSeq = useRef(0);
  const [loadKey, setLoadKey] = useState(0);
  const [signedOut, setSignedOut] = useState(false);
  const [keepPage, setKeepPage] = useState(false);
  // Who `user` is right now, for the callbacks that must not wait for a render to know.
  const currentId = useRef<string | null>(null);

  /** What a look at the session learned. */
  const learn = useCallback((next: User | null) => {
    const id = next?.id ?? null;
    // Another person, or nobody, is a change like any other: what was asked on behalf of the one before is old.
    if (id !== currentId.current) changes.current += 1;
    currentId.current = id;
    if (next !== null) setSignedOut(false);
    setUser(next);
  }, []);

  const put = useCallback(
    (next: User | null) => {
      changes.current += 1;
      learn(next);
    },
    [learn],
  );

  /** A person left on purpose (here, or in another tab): the guards will not hand the next one a way back. */
  const leave = useCallback(() => {
    if (currentId.current !== null) setSignedOut(true);
    put(null);
  }, [put]);

  useEffect(() => {
    let cancelled = false;
    const started = changes.current;
    const mine = ++lookSeq.current;
    lastLook.current = Date.now();

    client
      .me()
      .then((current) => {
        // Out of date like any other look: this tab changed the user meanwhile, or a newer look was sent.
        if (!cancelled && changes.current === started && lookSeq.current === mine) learn(current);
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
  }, [client, loadKey, learn]);

  // The page below is built again when it was built for someone and now there is someone else or nobody.
  // From nobody to a person it is not: there is nothing of a previous account to clear, and a form half
  // filled by a visitor who then signs in would be lost for no reason. The first answer is the page load.
  const personId = user?.id ?? null;
  if (!loading && knownId !== personId) {
    setKnownId(personId);
    if (knownId !== undefined && knownId !== null && !keepPage) {
      setGeneration((current) => current + 1);
    }
    if (keepPage) setKeepPage(false);
  }

  /** Asks the API who is signed in. A different person, or nobody, rebuilds the page; the same one changes nothing. */
  const lookAgain = useCallback(async () => {
    const started = changes.current;
    const mine = ++lookSeq.current;
    lastLook.current = Date.now();
    // Out of date: this tab did something to the user meanwhile, or a newer look was sent after this one.
    const outOfDate = () => changes.current !== started || lookSeq.current !== mine;
    try {
      const current = await client.me();
      if (!outOfDate()) learn(current);
    } catch (error) {
      if (!outOfDate() && error instanceof ApiError && error.status === 401) learn(null);
      // Anything else (no network): what is shown stays, and the next look tries again.
    }
  }, [client, learn]);

  // A sign-in or a sign-out in another tab. The cookies are the browser's, so a sign-out there is one here.
  useEffect(
    () =>
      sync.subscribe((change) => {
        if (change === 'signed-out') leave();
        else void lookAgain();
      }),
    [sync, leave, lookAgain],
  );

  // Back in view after a while: the sign-in may have ended meanwhile (another tab, another device).
  const signedIn = user !== null;
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || !signedIn) return;
      if (Date.now() - lastLook.current < LOOK_AGAIN_EVERY_MS) return;
      void lookAgain();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [signedIn, lookAgain]);

  // The browser put back a page frozen when it was left (the back button): it is the last person's page, as
  // they left it. Treated as a page load - nobody is shown until the API says who is signed in.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      put(null);
      setLoading(true);
      setKnownId(undefined);
      setGeneration((current) => current + 1);
      setLoadKey((current) => current + 1);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [put]);

  const [sessionEpoch, setSessionEpoch] = useState(0);

  const value = useMemo<AuthContextValue>(() => {
    // The API says the session is gone; keep showing a signed-in user and every
    // next click would fail the same way.
    // Only if the user is still the one the request was made for: a slow 401 that belongs to the person who
    // left must not sign out the one who has come since.
    const forgetUserOn401 = async <T,>(action: Promise<T>): Promise<T> => {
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
    const sessionRenewed = <T,>(result: T): T => {
      setSessionEpoch((current) => current + 1);
      return result;
    };

    return {
      user,
      loading,
      signedOut,
      googleSignInUrl: client.googleSignInUrl,
      googleAddPasswordUrl: client.googleAddPasswordUrl,
      register: (input) =>
        client
          .register(input)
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
  }, [client, user, loading, signedOut, sessionEpoch, put, leave, sync]);

  return (
    <AuthContext.Provider value={value}>
      <Fragment key={generation}>
        {generation > 0 && <FocusAfterRestart />}
        {children}
      </Fragment>
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
