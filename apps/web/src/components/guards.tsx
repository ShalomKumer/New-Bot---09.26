import { Navigate, Outlet, useLocation } from 'react-router';
import type { Location } from 'react-router';
import { useAuth } from '../contexts/AuthContext.js';
import { NotFoundPage } from '../pages/NotFoundPage.js';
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
 * Every product route (bots, exchange accounts, connections, ...) - the site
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
 * Admin-only pages. A non-admin sees the same "not found" page as an unknown
 * URL - never a hint that an admin area exists, mirroring the API's own
 * 404-not-403 posture for resources a caller cannot access.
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
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
  if (user.role !== 'admin') return <NotFoundPage />;
  return <Outlet />;
};
