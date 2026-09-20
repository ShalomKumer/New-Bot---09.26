import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext.js';
import { useTheme } from '../contexts/ThemeContext.js';
import { MoonIcon, SunIcon } from './icons.js';

const iconButton =
  'flex size-10 items-center justify-center rounded-full text-ink-muted transition-colors ' +
  'hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-accent';

const ThemeToggle = () => {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dark ? 'מצב בהיר' : 'מצב כהה'}
      aria-pressed={dark}
      className={iconButton}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
};

const navLink =
  'hidden shrink-0 rounded-full px-3 py-1.5 text-sm font-medium tracking-tight text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:inline';

/** Links to product pages: only meaningful once the account can actually use them. */
const ProductLinks = () => {
  const { user } = useAuth();
  if (user === null || !user.emailVerified) return null;

  return (
    <>
      <Link to="/bots" className={navLink}>
        בוטים
      </Link>
      <Link to="/connections" className={navLink}>
        החיבורים שלי
      </Link>
      <Link to="/exchange-accounts" className={navLink}>
        חשבונות בורסה
      </Link>
      {user.role === 'admin' && (
        <Link to="/admin/bots" className={navLink}>
          ניהול
        </Link>
      )}
    </>
  );
};

const SessionMenu = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);

  if (user === null) return null;

  const handleLogout = async () => {
    setLeaving(true);
    try {
      await logout();
    } catch {
      // The session is already forgotten locally; nothing more to tell the user here.
    }
    navigate('/', { replace: true });
  };

  return (
    <>
      <span className="hidden truncate text-sm text-ink-muted sm:inline">{user.displayName}</span>
      <button
        type="button"
        onClick={handleLogout}
        disabled={leaving}
        className="h-9 rounded-full px-3 text-sm font-medium tracking-tight text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
      >
        התנתקות
      </button>
    </>
  );
};

export const Navbar = () => (
  <header className="sticky top-0 z-10 border-b border-line bg-surface/80 backdrop-blur">
    <nav
      aria-label="ראשי"
      className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4"
    >
      <Link
        to="/"
        className="shrink-0 text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        מסחר אוטומטי
      </Link>
      <div className="flex min-w-0 items-center gap-2">
        <ProductLinks />
        <SessionMenu />
        <ThemeToggle />
      </div>
    </nav>
  </header>
);
