import { Link } from 'react-router';
import { LEGAL_PATHS } from '../../lib/legalPaths.js';

const HELP_LINKS = [
  ['/help', 'עזרה'],
  ['/contact', 'יצירת קשר'],
] as const;

const LINKS = [
  ['terms', 'תנאי שימוש'],
  ['privacy', 'מדיניות פרטיות'],
  ['risk', 'גילוי סיכונים'],
] as const;

/** The foot of every page: the links to the help pages and to the legal documents. */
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
      {LINKS.map(([document, label]) => (
        <Link
          key={document}
          to={LEGAL_PATHS[document]}
          className="inline-flex min-h-6 items-center underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {label}
        </Link>
      ))}
    </nav>
    <p>© {new Date().getFullYear()} מסחר אוטומטי</p>
  </footer>
);
