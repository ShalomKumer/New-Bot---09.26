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

// Each link is 44 px high (rule 8 of docs/design.md). Two links stand side by side only in the list of the legal documents, with 24 px of room between
// them, so no two targets touch; the columns may shrink below their words (`minmax(0, max-content)`), so a larger text size wraps a link and never pushes
// the page sideways. The words are the foot's `text` token: `ink` on the light page, and on the dark band the band's own paper - so the
// contrast is that of the band in each theme and no tint is mixed in.
const link =
  'press-motion inline-flex min-h-11 items-center underline decoration-1 underline-offset-4 hover:decoration-2';

/**
 * A column of links under its name. The navigation carries the name for a screen reader; the name is plain text, so no page gains headings from its
 * foot. `twoColumns` sets the links two by two (the legal documents: four of them in one column made the foot a quarter taller).
 */
const LinkColumn = ({
  heading,
  links,
  twoColumns = false,
}: {
  readonly heading: string;
  readonly links: readonly (readonly [string, string])[];
  readonly twoColumns?: boolean;
}) => (
  <nav aria-label={heading} className="flex flex-col gap-1">
    <p className="text-small font-semibold">{heading}</p>
    <ul
      role="list"
      className={
        twoColumns ? 'grid grid-cols-[repeat(2,minmax(0,max-content))] gap-x-6' : 'flex flex-col'
      }
    >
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
 * The foot of every page of the new look (2026-12-10, version 4 of the design canvas; a quarter lower and under the first screen since 2026-12-11):
 * a band across the page - the dark green in the dark theme, the page's own shade with a line above it in the light one - with the site's name and
 * the sentence about the risk, the links of help and contact, and the legal documents (terms, privacy, the risk disclosure and the accessibility
 * statement, iron rule A6), and the year with the site's name under a line. No character and no mark: the foot carries the risk sentence, and Or
 * never stands near the risk. The operator's business details are NOT here (iron rule L11 is still a gap): nothing is written in their place, no
 * placeholder.
 */
export const SiteFooter = () => (
  <footer className="mt-4 w-full border-t border-line bg-bg text-ink dark:bg-fixed-ink dark:text-paper">
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-7 min-[720px]:gap-6 min-[720px]:py-9">
      <div className="flex flex-wrap gap-x-12 gap-y-5">
        <div className="flex min-w-0 flex-[2_1_16rem] flex-col gap-2 min-[720px]:gap-3">
          <p className="font-display text-section">{SITE_NAME}</p>
          <p className="max-w-sm text-small">{RISK_LINE}</p>
        </div>
        {/* The two columns of links wrap together: next to the name from 720 px, and side by side under it on a phone while they fit. */}
        <div className="flex flex-wrap gap-x-4 gap-y-3 min-[720px]:gap-x-12">
          <LinkColumn heading="עזרה" links={HELP_LINKS} />
          <LinkColumn heading="מסמכים משפטיים" links={LEGAL_LINKS} twoColumns />
        </div>
      </div>
      <p className="border-t border-line pt-4 text-small dark:border-paper/20">
        © <span className="num">{new Date().getFullYear()}</span> {SITE_NAME}
      </p>
    </div>
  </footer>
);
