import { Link } from 'react-router';
import { ACCESSIBILITY_PATH, LEGAL_PATHS } from '../../../lib/legalPaths.js';
import { RISK_LINE } from '../../../lib/riskLine.js';
import { SITE_NAME } from '../../../lib/site.js';

const HELP_LINKS = [
  ['/help', 'עזרה'],
  ['/contact', 'יצירת קשר'],
] as const;

const LEGAL_LINKS = [
  [LEGAL_PATHS.terms, 'תנאי שימוש'],
  [LEGAL_PATHS.privacy, 'מדיניות פרטיות'],
  [LEGAL_PATHS.risk, 'גילוי סיכונים'],
  [ACCESSIBILITY_PATH, 'הצהרת נגישות'],
] as const;

// Each link is 44 px high and its neighbours are above and below it in a column, never beside it (rule 8 of docs/design.md). The words are the foot's `text` token: `ink` on the
// light page, and on the dark band the band's own paper - so the contrast is that of the band in each theme and no tint is mixed in.
const link =
  'press-motion inline-flex min-h-11 items-center underline decoration-1 underline-offset-4 hover:decoration-2';

/** A column of links under its name. The navigation carries the name for a screen reader; the name is plain text, so no page gains headings from its foot. */
const LinkColumn = ({
  heading,
  links,
}: {
  readonly heading: string;
  readonly links: readonly (readonly [string, string])[];
}) => (
  <nav aria-label={heading} className="flex min-w-36 flex-1 flex-col gap-1">
    <p className="text-small font-semibold">{heading}</p>
    <ul role="list" className="flex flex-col">
      {links.map(([to, label]) => (
        <li key={to}>
          <Link to={to} className={link}>
            {label}
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);

/**
 * The foot of every page of the new look (2026-12-10, version 4 of the design canvas): a band across the page - the dark green in the dark
 * theme, the page's own shade with a line above it in the light one - with the site's name and the sentence about the risk, the links of
 * help and contact, and the legal documents (terms, privacy, the risk disclosure and the accessibility statement, iron rule A6), and the
 * year with the site's name under a line. No character and no mark: the foot carries the risk sentence, and Or never stands near the risk.
 * The operator's business details are NOT here (iron rule L11 is still a gap): nothing is written in their place, no placeholder.
 */
export const SiteFooter = () => (
  <footer className="mt-4 w-full border-t border-line bg-bg text-ink dark:bg-fixed-ink dark:text-paper">
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-7 px-4 py-10">
      <div className="flex flex-wrap gap-x-12 gap-y-8">
        <div className="flex min-w-60 flex-[2_1_16rem] flex-col gap-3">
          <p className="font-display text-section">{SITE_NAME}</p>
          <p className="max-w-sm text-small">{RISK_LINE}</p>
        </div>
        <LinkColumn heading="עזרה" links={HELP_LINKS} />
        <LinkColumn heading="מסמכים משפטיים" links={LEGAL_LINKS} />
      </div>
      <p className="border-t border-line pt-4 text-small dark:border-paper/20">
        © <span className="num">{new Date().getFullYear()}</span> {SITE_NAME}
      </p>
    </div>
  </footer>
);
