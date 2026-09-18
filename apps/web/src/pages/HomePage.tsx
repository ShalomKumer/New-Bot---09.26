import { Link } from 'react-router';
import { Alert } from '../components/Alert.js';
import { buttonClassName } from '../components/Button.js';
import { Layout } from '../components/Layout.js';
import { useAuth } from '../contexts/AuthContext.js';

const Welcome = () => (
  <>
    <p className="text-lg text-neutral-600 dark:text-neutral-300">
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

  return (
    <Layout title={`שלום, ${user.displayName}`}>
      {user.emailVerified ? (
        <p className="text-neutral-600 dark:text-neutral-300">
          החשבון מוכן. בקרוב: חיבור חשבון בורסה והפעלת בוטים.
        </p>
      ) : (
        <Alert tone="info">
          האימייל שלך עדיין לא אומת.{' '}
          <Link to="/verify-email" className="font-medium underline underline-offset-4">
            לאימות
          </Link>
        </Alert>
      )}
    </Layout>
  );
};
