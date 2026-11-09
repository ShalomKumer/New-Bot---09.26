import { Link } from 'react-router';
import { buttonClassName } from '../components/ui/Button.js';
import { Layout } from '../components/layout/Layout.js';

export const NotFoundPage = () => (
  <Layout title="הדף לא נמצא">
    <p className="text-ink-muted">הכתובת הזו לא מובילה לשום מקום.</p>
    <Link to="/" className={buttonClassName('secondary', 'self-start')}>
      לדף הבית
    </Link>
  </Layout>
);
