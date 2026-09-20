import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../api/http.js';

/**
 * Defense-in-depth alongside `RequireVerified`: that guard already keeps an
 * unverified user off every product page using the client's own session
 * state, but if a request still comes back `EMAIL_NOT_VERIFIED` (stale state,
 * a second tab, ...) this sends them to finish verifying instead of showing
 * a raw error for something the UI should never let them attempt.
 *
 * Returns a function pages call from their `catch`: it returns `true` (and
 * navigates) when it handled the error, so the caller skips its own error
 * display.
 */
export const useRedirectOnEmailNotVerified = (): ((error: unknown) => boolean) => {
  const navigate = useNavigate();

  // A stable reference: callers put this in a useEffect dependency array, and
  // a new function every render would re-fire that effect (and its API call)
  // on every state update instead of just once on mount.
  return useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
        navigate('/verify-email', { replace: true });
        return true;
      }
      return false;
    },
    [navigate],
  );
};
