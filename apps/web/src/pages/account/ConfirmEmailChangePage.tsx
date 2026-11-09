import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Layout } from '../../components/layout/Layout.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';

type Outcome =
  | { readonly status: 'working' }
  | { readonly status: 'done'; readonly email: string }
  /** `retryable`: the answer says nothing about the link itself (no connection, a server error), so it may still work. */
  | { readonly status: 'failed'; readonly message: string; readonly retryable: boolean }
  /** The address has no token: nothing here can work. */
  | { readonly status: 'missing' };

const MISSING_MESSAGE = 'הקישור חסר או שגוי. פתחו אותו שוב מהאימייל, או בקשו החלפה מחדש';
const TAKEN_MESSAGE = 'הכתובת נתפסה בינתיים על ידי חשבון אחר. בקשו החלפה לכתובת אחרת';
/** A server error may have come after the write: the address could already be the new one. */
const TROUBLE_MESSAGE =
  'אירעה שגיאה באישור. אפשר לנסות שוב. אם תתבקשו להתחבר מחדש, ייתכן שהכתובת כבר הוחלפה: התחברו עם הכתובת החדשה';
const CHANGED_MESSAGE = 'החשבון השתנה בזמן האישור, והקישור כבר לא תקף. בקשו את ההחלפה מחדש';
/**
 * A refusal of the request itself - the link is spent or dead, malformed, or the account cannot use
 * it - will answer the same way again. Only what says nothing about the link (no connection, a
 * server error, "too many requests") is worth another try.
 */
const isFinal = (error: unknown): boolean =>
  error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429;

/** What the page shows for a failed confirmation: the words for the code the API answered with. */
const failureOf = (error: unknown): Outcome => {
  const code = error instanceof ApiError ? error.code : undefined;
  return {
    status: 'failed',
    message:
      code === 'EMAIL_TAKEN'
        ? TAKEN_MESSAGE
        : code === 'ACCOUNT_CHANGED'
          ? CHANGED_MESSAGE
          : error instanceof ApiError && error.status >= 500
            ? TROUBLE_MESSAGE
            : describeError(error),
    retryable: !isFinal(error),
  };
};

/**
 * The page the emailed link opens, in the account area: the link only works for the account that
 * asked for the change, so a visitor is sent to sign in first and brought back with the token in the
 * address (like the email-verification link). The token is taken out of the address bar as soon as it
 * is read, and redeemed once - kept in the page's memory, so an answer that says nothing about the link
 * (no connection, a server error) can be tried again without opening the email anew.
 */
export const ConfirmEmailChangePage = () => {
  const { confirmEmailChange } = useAuth();
  const announce = useAnnounce();
  const [searchParams, setSearchParams] = useSearchParams();

  // Captured once: the token leaves the address bar as soon as it is read.
  const [token] = useState(() => searchParams.get('token'));
  const attempted = useRef(false);
  const [outcome, setOutcome] = useState<Outcome>(
    token === null ? { status: 'missing' } : { status: 'working' },
  );
  const firstStatus = useRef(outcome.status);

  const redeem = useCallback(
    (value: string) => {
      setOutcome({ status: 'working' });
      confirmEmailChange(value)
        .then((user) => {
          setOutcome({ status: 'done', email: user.email });
          announce('כתובת האימייל הוחלפה');
        })
        .catch((error: unknown) => setOutcome(failureOf(error)));
    },
    [confirmEmailChange, announce],
  );

  useEffect(() => {
    if (token === null || attempted.current) return;
    attempted.current = true;
    setSearchParams({}, { replace: true });
    redeem(token);
  }, [token, redeem, setSearchParams]);

  // The outcome replaces the "working" note: hand the focus to the page, not to nowhere. (Not on load.)
  useEffect(() => {
    if (outcome.status !== 'working' && outcome.status !== firstStatus.current) focusPageHeading();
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
      {outcome.status === 'failed' && outcome.retryable && token !== null && (
        <Button onClick={() => redeem(token)} className="w-full">
          נסו שוב
        </Button>
      )}
      {outcome.status !== 'working' && (
        <Link
          to="/account"
          className={buttonClassName(
            outcome.status === 'failed' && outcome.retryable ? 'secondary' : 'primary',
            'w-full',
          )}
        >
          לחשבון שלי
        </Link>
      )}
    </Layout>
  );
};
