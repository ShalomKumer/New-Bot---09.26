import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Layout } from '../../components/layout/Layout.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useCooldown } from '../../hooks/useCooldown.js';
import { FixEmailForm } from './FixEmailForm.js';

/** Mirrors the API's per-account cooldown on the resend route. */
export const RESEND_COOLDOWN_SECONDS = 60;

type Redemption =
  | { readonly status: 'idle' }
  | { readonly status: 'verifying' }
  | { readonly status: 'verified' }
  | { readonly status: 'failed'; readonly message: string };

interface Notice {
  readonly tone: 'success' | 'error';
  readonly text: string;
}

/** The page that verifies the account's address: it redeems the emailed link, or waits for it and offers to send another. */
export const VerifyEmailPage = () => {
  const { user, verifyEmail, resendVerification } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Captured once: the token leaves the address bar as soon as it is used.
  const [token] = useState(() => searchParams.get('token'));
  const attempted = useRef(false);
  const [redemption, setRedemption] = useState<Redemption>(
    token === null ? { status: 'idle' } : { status: 'verifying' },
  );

  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);
  const { remaining: cooldown, counting, start: setCooldown } = useCooldown();

  // "Wrong address?": closing the form removes the control that has focus, so put it back on the
  // button that opened it.
  const [fixing, setFixing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasFixing = useRef(false);
  useEffect(() => {
    if (wasFixing.current && !fixing) trigger.current?.focus();
    wasFixing.current = fixing;
  }, [fixing]);

  // Redeem once the session is known: the link only works for the account it was sent to.
  useEffect(() => {
    if (user === null || token === null || attempted.current) return;
    attempted.current = true;
    setSearchParams({}, { replace: true });
    if (user.emailVerified) return;

    verifyEmail(token)
      .then(() => setRedemption({ status: 'verified' }))
      .catch((error: unknown) =>
        setRedemption({ status: 'failed', message: describeError(error) }),
      );
  }, [user, token, verifyEmail, setSearchParams]);

  if (user === null) return null;

  const handleResend = async () => {
    setSending(true);
    setNotice(undefined);
    try {
      await resendVerification();
      setNotice({ tone: 'success', text: 'קישור חדש נשלח. בדקו את תיבת הדואר' });
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      setNotice({ tone: 'error', text: describeError(error) });
      if (error instanceof ApiError && error.code === 'VERIFICATION_COOLDOWN') {
        setCooldown(RESEND_COOLDOWN_SECONDS);
      }
    } finally {
      setSending(false);
    }
  };

  /** The address moved and a fresh link went to it: the old address's failures and cooldown are history. */
  const handleFixed = (email: string) => {
    setFixing(false);
    setRedemption({ status: 'idle' });
    setNotice({ tone: 'success', text: `הכתובת עודכנה. שלחנו קישור אימות אל ${email}` });
    setCooldown(RESEND_COOLDOWN_SECONDS);
  };

  if (user.emailVerified || redemption.status === 'verified') {
    return (
      <Layout title="אימות אימייל">
        <Alert tone="success">האימייל אומת בהצלחה</Alert>
        <Link to="/" className={buttonClassName('primary', 'w-full')}>
          המשך
        </Link>
      </Layout>
    );
  }

  return (
    <Layout title="אימות אימייל">
      {redemption.status === 'verifying' && <Alert tone="info">מאמתים את הקישור…</Alert>}
      {redemption.status === 'failed' && <Alert tone="error">{redemption.message}</Alert>}

      <div className="flex flex-col gap-3 text-ink">
        <p>
          שלחנו קישור אימות אל{' '}
          <strong dir="ltr" className="font-medium">
            {user.email}
          </strong>
          . פתחו אותו מהדפדפן הזה, כשאתם מחוברים לחשבון.
        </p>
        <p className="text-sm text-ink-muted">
          לא הגיע? בדקו בתיקיית הספאם, או בקשו קישור חדש. הקישור תקף ל־24 שעות.
        </p>
      </div>

      {notice !== undefined && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {fixing ? (
        <FixEmailForm
          currentEmail={user.email}
          onFixed={handleFixed}
          onCancel={() => setFixing(false)}
        />
      ) : (
        <div className="flex flex-col items-center gap-1">
          <Button
            variant="secondary"
            onClick={handleResend}
            loading={sending}
            disabled={counting || redemption.status === 'verifying'}
            className="w-full"
          >
            {counting ? `אפשר לבקש שוב בעוד ${cooldown} שניות` : 'שליחת קישור חדש'}
          </Button>
          <TextButton
            ref={trigger}
            disabled={redemption.status === 'verifying'}
            onClick={() => {
              setNotice(undefined);
              setFixing(true);
            }}
          >
            הכתובת שגויה?
          </TextButton>
        </div>
      )}
    </Layout>
  );
};
