import { Navigate, Outlet, useLocation } from 'react-router';
import type { Location } from 'react-router';
import { useAuth } from '../contexts/AuthContext.js';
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
    <SpinnerIcon className="size-8 text-neutral-400" />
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
