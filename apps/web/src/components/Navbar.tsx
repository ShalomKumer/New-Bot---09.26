import { Link } from 'react-router';
import { useTheme } from '../contexts/ThemeContext.js';
import { MoonIcon, SunIcon } from './icons.js';

const ThemeToggle = () => {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dark ? 'מצב בהיר' : 'מצב כהה'}
      aria-pressed={dark}
      className="flex size-10 items-center justify-center rounded-full text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-50"
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
};

export const Navbar = () => (
  <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/80 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/80">
    <nav
      aria-label="ראשי"
      className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4"
    >
      <Link
        to="/"
        className="text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
      >
        מסחר אוטומטי
      </Link>
      <ThemeToggle />
    </nav>
  </header>
);
