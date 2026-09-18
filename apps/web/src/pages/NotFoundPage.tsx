import { Link } from 'react-router';
import { buttonClassName } from '../components/Button.js';
import { Layout } from '../components/Layout.js';

export const NotFoundPage = () => (
  <Layout title="הדף לא נמצא">
    <p className="text-neutral-600 dark:text-neutral-300">הכתובת הזו לא מובילה לשום מקום.</p>
    <Link to="/" className={buttonClassName('secondary', 'self-start')}>
      לדף הבית
    </Link>
  </Layout>
);
