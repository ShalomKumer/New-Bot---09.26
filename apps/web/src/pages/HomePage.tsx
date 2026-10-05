import { Link, Navigate } from 'react-router';
import { buttonClassName } from '../components/Button.js';
import { Layout } from '../components/Layout.js';
import { useAuth } from '../contexts/AuthContext.js';

const Welcome = () => (
  <>
    <p className="text-lg text-ink-muted">
      אות אחד מ־TradingView, מבוצע אוטומטית בחשבון הבורסה שלך.
    </p>
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link to="/register" className={buttonClassName('primary', 'flex-1')}>
        הרשמה
      </Link>
      <Link to="/login" className={buttonClassName('secondary', 'flex-1')}>
        התחברות
      </Link>
    </div>
  </>
);

export const HomePage = () => {
  const { user, loading } = useAuth();

  if (loading) return null;

  if (user === null) {
    return (
      <Layout title="מסחר אוטומטי">
        <Welcome />
      </Layout>
    );
  }

  // The site has no unverified-but-functional tier: send them to finish
  // verifying instead of showing a link on a page they cannot really use yet.
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;

  return (
    <Layout title={`שלום, ${user.displayName}`}>
      <p className="text-ink-muted">החשבון מוכן. בחרו אסטרטגיה וחברו חשבון בורסה כדי להתחיל.</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link to="/strategies" className={buttonClassName('primary', 'flex-1')}>
          לאסטרטגיות
        </Link>
        <Link to="/exchange-accounts" className={buttonClassName('secondary', 'flex-1')}>
          חשבונות בורסה
        </Link>
      </div>
    </Layout>
  );
};
