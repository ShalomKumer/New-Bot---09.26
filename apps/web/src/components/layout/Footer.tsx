import { Link } from 'react-router';
import { ACCESSIBILITY_PATH, LEGAL_PATHS } from '../../lib/legalPaths.js';

const HELP_LINKS = [
  ['/help', 'עזרה'],
  ['/contact', 'יצירת קשר'],
] as const;

const LINKS = [
  [LEGAL_PATHS.terms, 'תנאי שימוש'],
  [LEGAL_PATHS.privacy, 'מדיניות פרטיות'],
  [LEGAL_PATHS.risk, 'גילוי סיכונים'],
  [ACCESSIBILITY_PATH, 'הצהרת נגישות'],
] as const;

/** The foot of every page: the links to the help pages, to the legal documents and to the accessibility statement. */
export const Footer = () => (
  <footer className="mx-auto flex w-full max-w-5xl flex-col items-center gap-2 px-4 py-6 text-xs text-ink-muted">
    <nav aria-label="עזרה" className="flex flex-wrap justify-center gap-x-5 gap-y-1">
      {HELP_LINKS.map(([to, label]) => (
        <Link
          key={to}
          to={to}
          className="inline-flex min-h-6 items-center underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {label}
        </Link>
      ))}
    </nav>
    <nav aria-label="מסמכים משפטיים" className="flex flex-wrap justify-center gap-x-5 gap-y-1">
      {LINKS.map(([to, label]) => (
        <Link
          key={to}
          to={to}
          className="inline-flex min-h-6 items-center underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {label}
        </Link>
      ))}
    </nav>
    <p>© {new Date().getFullYear()} מסחר אוטומטי</p>
  </footer>
);
