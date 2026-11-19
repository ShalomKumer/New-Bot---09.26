import { Link } from 'react-router';
import { accountPath } from '../../account/tabs.js';
import { Alert } from '../ui/Alert.js';

/** For an admin whose account has no two-factor yet: why the admin tools are missing, and the way to them. */
export const TwoFactorNotice = () => (
  <Alert tone="info">
    כדי לנהל אסטרטגיות ומדריכים יש להפעיל אימות דו-שלבי בחשבון.{' '}
    <Link
      to={accountPath('security')}
      className="font-medium text-accent underline-offset-4 hover:underline"
    >
      להפעלה בעמוד החשבון
    </Link>
  </Alert>
);
