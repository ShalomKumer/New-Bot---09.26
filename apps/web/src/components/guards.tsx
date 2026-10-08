import { Navigate, Outlet, useLocation } from 'react-router';
import type { Location } from 'react-router';
import { useAuth } from '../contexts/AuthContext.js';
import { NotFoundPage } from '../pages/NotFoundPage.js';
import { TwoFactorNeededPage } from '../pages/TwoFactorNeededPage.js';
import { SpinnerIcon } from './icons.js';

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

const SessionCheck = () => (
  <div role="status" aria-label="טוען" className="flex min-h-dvh items-center justify-center">
    <SpinnerIcon className="size-8 text-ink-muted" />
  </div>
);

/** Signed-in users only. A visitor is sent to sign in and brought back afterwards. */
export const RequireAuth = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <SessionCheck />;
  if (user === null) {
    const state: RedirectState = {
      from: { pathname: location.pathname, search: location.search },
    };
    return <Navigate to="/login" replace state={state} />;
  }
  return <Outlet />;
};

/** Sign-in and registration make no sense for someone already signed in. */
export const RequireGuest = () => {
  const { user, loading } = useAuth();

  if (loading) return <SessionCheck />;
  if (user !== null) return <Navigate to={user.emailVerified ? '/' : '/verify-email'} replace />;
  return <Outlet />;
};

/**
 * Every product route (strategies, bots, guides, ...) - the site
 * has no unverified-but-functional tier. A visitor is sent to sign in and
 * brought back afterwards, exactly like `RequireAuth`; a signed-in but
 * unverified user is sent to finish verifying instead of seeing the page.
 */
export const RequireVerified = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <SessionCheck />;
  if (user === null) {
    const state: RedirectState = {
      from: { pathname: location.pathname, search: location.search },
    };
    return <Navigate to="/login" replace state={state} />;
  }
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
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <SessionCheck />;
  if (user === null) {
    const state: RedirectState = {
      from: { pathname: location.pathname, search: location.search },
    };
    return <Navigate to="/login" replace state={state} />;
  }
  // Role is checked before verification: a non-admin must see the same "not
  // found" page whether or not they happen to be verified, never a redirect
  // that confirms an admin area exists behind the email-verification wall.
  if (user.role !== 'admin') return <NotFoundPage />;
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
  // The API closes admin routes to an admin without two-factor; say why instead of showing a page
  // whose every call would fail.
  if (!user.twoFactorEnabled) return <TwoFactorNeededPage />;
  return <Outlet />;
};
