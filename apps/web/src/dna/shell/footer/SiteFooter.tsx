import { Link } from 'react-router';
import { LEGAL_PATHS } from '../../../lib/legalPaths.js';
import { SITE_NAME } from '../../../lib/site.js';

const HELP_LINKS = [
  ['/help', 'עזרה'],
  ['/contact', 'יצירת קשר'],
] as const;

const LEGAL_LINKS = [
  ['terms', 'תנאי שימוש'],
  ['privacy', 'מדיניות פרטיות'],
  ['risk', 'גילוי סיכונים'],
] as const;

// Each link is 44 px high and its neighbours do not overlap (rule 8 of docs/design.md); the text is `muted`, 5.7:1 on the page.
const link =
  'press-motion inline-flex min-h-11 items-center rounded-full px-3 underline underline-offset-4 hover:text-ink';

/**
 * The foot of every page of the new look: two rows of links, centred (help and contact; terms, privacy and the risk disclosure), and
 * the year with the site's name. The link to the accessibility statement (iron rule A6) joins the second row with the page itself,
 * in the branch that builds the legal pages (`docs/design/legal.md`): a link to a page that does not exist would lead to a 404.
 */
export const SiteFooter = () => (
  <footer className="mx-auto flex w-full max-w-5xl flex-col items-center gap-1 px-4 py-8 text-small text-muted">
    <nav aria-label="עזרה">
      <ul role="list" className="flex flex-wrap justify-center">
        {HELP_LINKS.map(([to, label]) => (
          <li key={to}>
            <Link to={to} className={link}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
    <nav aria-label="מסמכים משפטיים">
      <ul role="list" className="flex flex-wrap justify-center">
        {LEGAL_LINKS.map(([document, label]) => (
          <li key={document}>
            <Link to={LEGAL_PATHS[document]} className={link}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
    <p className="pt-2">
      © <span className="num">{new Date().getFullYear()}</span> {SITE_NAME}
    </p>
  </footer>
);
