import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { buttonClassName } from '../../components/Button.js';
import { Layout } from '../../components/Layout.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../hooks/focusPageHeading.js';

type Outcome =
  | { readonly status: 'working' }
  | { readonly status: 'done'; readonly email: string }
  | { readonly status: 'failed'; readonly message: string }
  /** The address has no token: nothing here can work. */
  | { readonly status: 'missing' };

const MISSING_MESSAGE = 'הקישור חסר או שגוי. פתחו אותו שוב מהאימייל, או בקשו החלפה מחדש';
const TAKEN_MESSAGE = 'הכתובת נתפסה בינתיים על ידי חשבון אחר. בקשו החלפה לכתובת אחרת';

/**
 * The page the emailed link opens, in the account area: the link only works for the account that
 * asked for the change, so a visitor is sent to sign in first and brought back with the token in the
 * address (like the email-verification link). The token is taken out of the address bar as soon as it
 * is read, and redeemed once.
 */
export const ConfirmEmailChangePage = () => {
  const { confirmEmailChange } = useAuth();
  const announce = useAnnounce();
  const [searchParams, setSearchParams] = useSearchParams();

  // Captured once: the token leaves the address bar as soon as it is used.
  const [token] = useState(() => searchParams.get('token'));
  const attempted = useRef(false);
  const [outcome, setOutcome] = useState<Outcome>(
    token === null ? { status: 'missing' } : { status: 'working' },
  );
  const firstStatus = useRef(outcome.status);

  useEffect(() => {
    if (token === null || attempted.current) return;
    attempted.current = true;
    setSearchParams({}, { replace: true });

    confirmEmailChange(token)
      .then((user) => {
        setOutcome({ status: 'done', email: user.email });
        announce('כתובת האימייל הוחלפה');
      })
      .catch((error: unknown) =>
        setOutcome({
          status: 'failed',
          message:
            error instanceof ApiError && error.code === 'EMAIL_TAKEN'
              ? TAKEN_MESSAGE
              : describeError(error),
        }),
      );
  }, [token, confirmEmailChange, setSearchParams, announce]);

  // The outcome replaces the "working" note: hand the focus to the page, not to nowhere. (Not on load.)
  useEffect(() => {
    if (outcome.status !== firstStatus.current) focusPageHeading();
  }, [outcome.status]);

  return (
    <Layout title="החלפת כתובת אימייל">
      {outcome.status === 'working' && <Alert tone="info">מאשרים את הכתובת החדשה…</Alert>}
      {outcome.status === 'missing' && <Alert tone="error">{MISSING_MESSAGE}</Alert>}
      {outcome.status === 'failed' && <Alert tone="error">{outcome.message}</Alert>}
      {outcome.status === 'done' && (
        <Alert tone="success" silent>
          כתובת האימייל של החשבון היא עכשיו <bdi className="font-medium">{outcome.email}</bdi>. כל
          המכשירים האחרים נותקו, והדפדפן הזה נשאר מחובר.
        </Alert>
      )}
      {outcome.status !== 'working' && (
        <Link to="/account" className={buttonClassName('primary', 'w-full')}>
          לחשבון שלי
        </Link>
      )}
    </Layout>
  );
};
