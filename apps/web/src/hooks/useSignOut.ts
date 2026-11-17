import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext.js';

/** What is said when the API could not end the sign-in: the account is still open in this browser (iron rule S9). */
export const SIGN_OUT_FAILED_MESSAGE =
  'לא הצלחנו להתנתק, והחשבון עדיין פתוח בדפדפן הזה. בדקו את החיבור ונסו שוב.';

/**
 * The way out of a signed-in session. A sign-out the API could not end is told to the caller and never shown as done:
 * the account is still open in this browser (iron rule S9). `onFailed(false)` when a try starts, `onFailed(true)` when
 * the API could not end the sign-in; a success goes to the home page. A press while one is under way is ignored.
 */
export const useSignOut = (onFailed: (failed: boolean) => void) => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);

  const signOut = async () => {
    if (leaving) return;
    setLeaving(true);
    onFailed(false);
    try {
      await logout();
    } catch {
      // The API did not end the sign-in, so the account is still open in this browser: say so, never
      // walk away as if it were done (iron rule S9). The button stays where it was, ready for another try.
      setLeaving(false);
      onFailed(true);
      return;
    }
    navigate('/', { replace: true });
  };

  return { leaving, signOut };
};
