import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useAuth } from '../../../contexts/AuthContext.js';

export interface SessionMenuProps {
  /** Told when a sign-out starts (false) and when the API could not end it (true). */
  readonly onSignOutFailed: (failed: boolean) => void;
}

/**
 * The signed-in person's name and the way out. A sign-out the API could not end is told to the bar and never
 * shown as done: the account is still open in this browser (iron rule S9).
 */
export const SessionMenu = ({ onSignOutFailed }: SessionMenuProps) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);

  if (user === null) return null;

  const handleLogout = async () => {
    if (leaving) return;
    setLeaving(true);
    onSignOutFailed(false);
    try {
      await logout();
    } catch {
      // The API did not end the sign-in, so the account is still open in this browser: say so, never
      // walk away as if it were done (iron rule S9). The button stays where it was, ready for another try.
      setLeaving(false);
      onSignOutFailed(true);
      return;
    }
    navigate('/', { replace: true });
  };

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
        onClick={handleLogout}
        // Not `disabled`: a button that goes disabled can drop the focus of the keyboard user who pressed it.
        aria-disabled={leaving || undefined}
        className="h-9 rounded-full px-3 text-sm font-medium tracking-tight text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-disabled:opacity-50"
      >
        התנתקות
      </button>
    </>
  );
};
