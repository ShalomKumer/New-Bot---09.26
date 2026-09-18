import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../contexts/AuthContext.js';
import { useTheme } from '../contexts/ThemeContext.js';
import { MoonIcon, SunIcon } from './icons.js';

const iconButton =
  'flex size-10 items-center justify-center rounded-full text-neutral-600 transition-colors ' +
  'hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-blue-600 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-50';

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
      <span className="hidden truncate text-sm text-neutral-600 sm:inline dark:text-neutral-300">
        {user.displayName}
      </span>
      <button
        type="button"
        onClick={handleLogout}
        disabled={leaving}
        className="h-9 rounded-full px-3 text-sm font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-50"
      >
        התנתקות
      </button>
    </>
  );
};

export const Navbar = () => (
  <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/80 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/80">
    <nav
      aria-label="ראשי"
      className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4"
    >
      <Link
        to="/"
        className="shrink-0 text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
      >
        מסחר אוטומטי
      </Link>
      <div className="flex min-w-0 items-center gap-2">
        <SessionMenu />
        <ThemeToggle />
      </div>
    </nav>
  </header>
);
