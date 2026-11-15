import { NavLink } from 'react-router';
import { useAuth } from '../../../contexts/AuthContext.js';
import { useSignOut } from '../../../hooks/useSignOut.js';

export interface SessionMenuProps {
  /** Told when a sign-out starts (false) and when the API could not end it (true). */
  readonly onSignOutFailed: (failed: boolean) => void;
}

/**
 * The signed-in person's name and the way out. A sign-out the API could not end is told to the bar and never
 * shown as done: the account is still open in this browser (iron rule S9).
 */
export const SessionMenu = ({ onSignOutFailed }: SessionMenuProps) => {
  const { user } = useAuth();
  const { leaving, signOut } = useSignOut(onSignOutFailed);

  if (user === null) return null;

  return (
    <>
      {user.emailVerified ? (
        // The name is the way to the account page; the accessible name says where it goes.
        <NavLink
          to="/account"
          aria-label={`החשבון של ${user.displayName}`}
          className="hidden min-w-0 shrink truncate rounded-full px-3 py-1.5 text-sm text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:inline"
        >
          {user.displayName}
        </NavLink>
      ) : (
        <span className="hidden truncate text-sm text-ink-muted sm:inline">{user.displayName}</span>
      )}
      <button
        type="button"
        onClick={signOut}
        // Not `disabled`: a button that goes disabled can drop the focus of the keyboard user who pressed it.
        aria-disabled={leaving || undefined}
        className="h-9 rounded-full px-3 text-sm font-medium tracking-tight text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-disabled:opacity-50"
      >
        התנתקות
      </button>
    </>
  );
};
