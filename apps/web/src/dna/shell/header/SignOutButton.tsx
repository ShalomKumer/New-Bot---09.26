import { useAuth } from '../../../contexts/AuthContext.js';
import { useSignOut } from '../../../hooks/useSignOut.js';
import { barButton } from './headerStyles.js';

/**
 * The way out, for someone signed in; it stays in the bar at every width. A sign-out the API could not end is told to the bar and
 * never shown as done: the account is still open in this browser (iron rule S9). Not `disabled`: a button that goes disabled can
 * drop the focus of the keyboard user who pressed it.
 */
export const SignOutButton = ({
  onFailed,
}: {
  /** Told when a try starts (false) and when the API could not end the sign-in (true). */
  readonly onFailed: (failed: boolean) => void;
}) => {
  const { user } = useAuth();
  const { leaving, signOut } = useSignOut(onFailed);

  if (user === null) return null;

  return (
    <button
      type="button"
      onClick={signOut}
      aria-disabled={leaving || undefined}
      className={barButton}
    >
      התנתקות
    </button>
  );
};
