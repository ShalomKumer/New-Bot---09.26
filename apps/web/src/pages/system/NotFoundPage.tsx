import { Link } from 'react-router';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { QuietLinks } from '../../dna/system/QuietLinks.js';

/** Where a person who does not want the home page can go instead (docs/design/system-pages.md, round 1). */
const WAYS_OUT = [
  { to: '/help', label: 'עזרה' },
  { to: '/contact', label: 'יצירת קשר' },
] as const;

/**
 * The page for an address that leads nowhere: the card with Or, sad and looking around once, one sentence, the orange way home and
 * two quiet links. The same page is shown for an address in the admin area to someone who is not an admin (the guard renders it), so
 * nothing on it hints that something is there (docs/design/system-pages.md, round 2).
 */
export const NotFoundPage = () => (
  <SignInPage title="הדף לא נמצא" mood="searching">
    <p className="text-muted">הכתובת הזו לא מובילה לשום מקום.</p>
    <Link to="/" className={buttonClassName('primary', 'w-full')}>
      לדף הבית
    </Link>
    <QuietLinks links={WAYS_OUT} />
  </SignInPage>
);
