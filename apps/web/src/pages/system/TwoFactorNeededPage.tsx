import { Link } from 'react-router';
import { buttonClassName } from '../components/ui/Button.js';
import { Layout } from '../components/layout/Layout.js';
import { TwoFactorNotice } from '../components/auth/TwoFactorNotice.js';

/** What an admin without two-factor sees in place of an admin page. */
export const TwoFactorNeededPage = () => (
  <Layout title="נדרש אימות דו-שלבי">
    <TwoFactorNotice />
    <Link to="/account" className={buttonClassName('primary', 'w-full')}>
      לעמוד החשבון
    </Link>
  </Layout>
);
