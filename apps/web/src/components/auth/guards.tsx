import { Navigate, Outlet, useLocation } from 'react-router';
import type { Location } from 'react-router';
import { useAuth } from '../../contexts/AuthContext.js';
import { NotFoundPage } from '../../pages/NotFoundPage.js';
import { TwoFactorNeededPage } from '../../pages/TwoFactorNeededPage.js';
import { SpinnerIcon } from '../ui/icons.js';

/** Where a sign-in should return to, carried in the router state by `RequireAuth`. */
export interface RedirectState {
  readonly from?: Pick<Location, 'pathname' | 'search'>;
}

// Only a path inside this app: never an absolute or protocol-relative URL.
export const returnPathOf = (state: unknown): string | undefined => {
  const from = (state as RedirectState | null)?.from;
  if (from === undefined || !from.pathname.startsWith('/') || from.pathname.startsWith('//')) {
    return undefined;
  }
  return `${from.pathname}${from.search}`;
};

/** Sends the person to `to`, and brings them back to where they were headed once that is done. */
const redirectWithReturn = (to: string, location: Location) => {
  const state: RedirectState = { from: { pathname: location.pathname, search: location.search } };
  return <Navigate to={to} replace state={state} />;
};

/**
 * A visitor is sent to sign in, and brought back to where they were headed afterwards. Someone who has just
 * signed out is sent to the same page with no way back: the next person to sign in on this device must not be
 * taken to the last one's page (iron rule S9).
 */
const signInRedirect = (location: Location, signedOut: boolean) =>
  signedOut ? <Navigate to="/login" replace /> : redirectWithReturn('/login', location);

/**
 * An account with documents still to accept (a new one made with Google, or any one after a document
 * changed) is sent to the screen that collects the answer, and brought back to where it was headed.
 * The API keeps the product closed meanwhile; this only spares the person a page full of refusals.
 */
const acceptFirstRedirect = (location: Location) => redirectWithReturn('/legal/accept', location);

/** What a page shows while it is still asking who is signed in: the guards, and the home page. */
export const SessionCheck = () => (
  <div role="status" aria-label="טוען" className="flex min-h-dvh items-center justify-center">
    <SpinnerIcon className="size-8 text-ink-muted" />
  </div>
);

/** Signed-in users only. A visitor is sent to sign in and brought back afterwards. */
export const RequireAuth = () => {
  const { user, loading, signedOut } = useAuth();
  const location = useLocation();

  if (loading) return <SessionCheck />;
  if (user === null) return signInRedirect(location, signedOut);
  return <Outlet />;
};

/**
 * Signed in, and nothing left to accept: for the pages that are not the product itself but need the
 * documents accepted all the same (email verification). `/legal/accept` is the one page under
 * `RequireAuth` alone.
 */
export const RequireAccepted = () => {
  const { user, loading, signedOut } = useAuth();
  const location = useLocation();

  if (loading) return <SessionCheck />;
  if (user === null) return signInRedirect(location, signedOut);
  if (user.legalPending.length > 0) return acceptFirstRedirect(location);
  return <Outlet />;
};

/** Sign-in and registration make no sense for someone already signed in. */
export const RequireGuest = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <SessionCheck />;
  if (user !== null) {
    // Signing in from a deep link: `location.state` still carries the way back that sent the person
    // to sign in, and the accept screen hands it on.
    if (user.legalPending.length > 0) {
      return <Navigate to="/legal/accept" replace state={location.state} />;
    }
    // The same goes for an account that signs in on the way to a link from an email: the page that signs
    // it in has not navigated yet when this guard sees the user, so the way back is taken here, or the
    // person lands on the home page and has to open the link again.
    if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
    return <Navigate to={returnPathOf(location.state) ?? '/'} replace />;
  }
  return <Outlet />;
};

export interface RequireVerifiedProps {
  /**
   * For the pages an account must keep even before it accepts the documents in force: its own bots (to
   * see, pause and delete them - whoever declines new terms must be able to stop what runs for them)
   * and its account (password, two-factor, sessions). What the API leaves open the page leaves open;
   * anything on them that starts or moves a bot is refused by the API and ends at the accept screen.
   */
  readonly allowUnacceptedLegal?: boolean;
}

/**
 * Every product route (strategies, bots, guides, ...) - the site
 * has no unverified-but-functional tier. A visitor is sent to sign in and
 * brought back afterwards, exactly like `RequireAuth`; an account with documents
 * still to accept goes to `/legal/accept` first; a signed-in but
 * unverified user is sent to finish verifying instead of seeing the page.
 */
export const RequireVerified = ({ allowUnacceptedLegal = false }: RequireVerifiedProps) => {
  const { user, loading, signedOut } = useAuth();
  const location = useLocation();

  if (loading) return <SessionCheck />;
  if (user === null) return signInRedirect(location, signedOut);
  if (!allowUnacceptedLegal && user.legalPending.length > 0) return acceptFirstRedirect(location);
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
  return <Outlet />;
};

/**
 * Admin-only pages. A non-admin - verified or not - sees the same "not found"
 * page as an unknown URL, so the UI never hints that an admin area exists.
 * That is presentation only: the API answers 403 to a non-admin and is the
 * real boundary. An admin whose email is unverified is sent to verification.
 */
export const RequireAdmin = () => {
  const { user, loading, signedOut } = useAuth();
  const location = useLocation();

  if (loading) return <SessionCheck />;
  if (user === null) return signInRedirect(location, signedOut);
  // Role is checked before verification: a non-admin must see the same "not
  // found" page whether or not they happen to be verified, never a redirect
  // that confirms an admin area exists behind the email-verification wall.
  if (user.role !== 'admin') return <NotFoundPage />;
  if (user.legalPending.length > 0) return acceptFirstRedirect(location);
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
  // The API closes admin routes to an admin without two-factor; say why instead of showing a page
  // whose every call would fail.
  if (!user.twoFactorEnabled) return <TwoFactorNeededPage />;
  return <Outlet />;
};
