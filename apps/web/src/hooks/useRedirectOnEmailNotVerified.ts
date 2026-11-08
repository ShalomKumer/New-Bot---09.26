import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError } from '../api/http.js';
import type { RedirectState } from '../components/auth/guards.js';
import { useAuth } from '../contexts/AuthContext.js';

/**
 * Defense-in-depth alongside `RequireVerified`: that guard already keeps an
 * unverified user, or one with documents still to accept, off every product
 * page using the client's own session state, but if a request still comes
 * back `EMAIL_NOT_VERIFIED` or `LEGAL_CONSENT_REQUIRED` (stale state, a
 * second tab, a document that changed while the page was open) this sends
 * them to finish verifying - or to accept - instead of showing a raw error
 * for something the UI should never let them attempt.
 *
 * Returns a function pages call from their `catch`: it returns `true` (and
 * navigates) when it handled the error, so the caller skips its own error
 * display. For `LEGAL_CONSENT_REQUIRED` it returns `false`: the page keeps showing its own message
 * while the account is asked about, and the person is sent to accept once that is confirmed.
 */
export const useRedirectOnEmailNotVerified = (): ((error: unknown) => boolean) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshUser } = useAuth();

  // What the callback needs at the moment it runs, kept out of its dependencies: the context value is
  // a new object whenever the user changes, and a new callback here would re-run every effect that
  // lists it (and its API call).
  const latest = useRef({ location, refreshUser });
  useEffect(() => {
    latest.current = { location, refreshUser };
  });

  // A stable reference: callers put this in a useEffect dependency array, and
  // a new function every render would re-fire that effect (and its API call)
  // on every state update instead of just once on mount.
  return useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
        navigate('/verify-email', { replace: true });
        return true;
      }
      if (error instanceof ApiError && error.code === 'LEGAL_CONSENT_REQUIRED') {
        // The accept screen sends a person on when nothing is pending, so it is only worth going to
        // if the API confirms something is: otherwise the two would send each other back and forth.
        // Until then - and for good if the question could not be asked - the page shows its own
        // message, which is why this one is not "handled".
        const { location: here, refreshUser: refresh } = latest.current;
        const state: RedirectState = { from: { pathname: here.pathname, search: here.search } };
        void refresh().then((fresh) => {
          if (fresh !== null && fresh.legalPending.length > 0) {
            navigate('/legal/accept', { replace: true, state });
          }
        });
        return false;
      }
      return false;
    },
    [navigate],
  );
};
