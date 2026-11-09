import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/authClient.js';
import type { User } from '../../api/authClient.js';
import { noSessionSync } from '../../lib/sessionSync.js';
import { AuthContext } from './authContext.js';
import { FocusAfterRestart } from './FocusAfterRestart.js';
import type { AuthProviderProps } from './types.js';
import { useAuthActions } from './useAuthActions.js';

/** A tab that comes back into view looks at the session again, but not more often than this. */
const LOOK_AGAIN_EVERY_MS = 10_000;

/**
 * Holds who is signed in and gives the pages the actions on the session. When the person at the screen changes,
 * everything below it is built again and the other tabs are told (iron rule S9).
 */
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

  const value = useAuthActions({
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
  });

  return (
    <AuthContext.Provider value={value}>
      <Fragment key={generation}>
        {generation > 0 && <FocusAfterRestart />}
        {children}
      </Fragment>
    </AuthContext.Provider>
  );
};
