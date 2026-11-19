import { Link } from 'react-router';
import { accountPath } from '../../account/tabs.js';
import { ShieldIcon } from '../../dna/icons/icons.js';
import { CardPage } from '../../dna/shell/CardPage.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';

/**
 * What an admin without two-factor sees in place of an admin page: the card without the character (it is the operator's area), the
 * reason as a note with a shield - a real consequence gets its own note - and one button to the account page. The inline link of the
 * notice inside other pages is not repeated here: it would be a second way to the same place (docs/design/system-pages.md, round 2).
 */
export const TwoFactorNeededPage = () => (
  <CardPage title="נדרש אימות דו-שלבי">
    <Alert tone="info" icon={ShieldIcon}>
      כדי לנהל אסטרטגיות ומדריכים יש להפעיל אימות דו-שלבי בחשבון.
    </Alert>
    <Link to={accountPath('security')} className={buttonClassName('primary', 'w-full')}>
      לעמוד החשבון
    </Link>
  </CardPage>
);
