import { Link } from 'react-router';
import { LEGAL_PATHS } from './LegalLink.js';

const LINKS = [
  ['terms', 'תנאי שימוש'],
  ['privacy', 'מדיניות פרטיות'],
  ['risk', 'גילוי סיכונים'],
] as const;

export const Footer = () => (
  <footer className="mx-auto flex w-full max-w-5xl flex-col items-center gap-2 px-4 py-6 text-xs text-ink-muted">
    <nav aria-label="מסמכים משפטיים" className="flex flex-wrap justify-center gap-x-5 gap-y-1">
      {LINKS.map(([document, label]) => (
        <Link
          key={document}
          to={LEGAL_PATHS[document]}
          className="underline underline-offset-4 hover:text-ink"
        >
          {label}
        </Link>
      ))}
    </nav>
    <p>© {new Date().getFullYear()} מסחר אוטומטי</p>
  </footer>
);
