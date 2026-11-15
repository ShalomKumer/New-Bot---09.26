import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Address } from '../../dna/ui/Address.js';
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

/**
 * The page that verifies the account's address: it redeems the emailed link, or waits for it and offers to send another. In the new look
 * (docs/design/auth.md, page 1): the address stands out on the butter highlight, "שליחת קישור חדש" is the outline button (the main act
 * happens in the inbox), the fix opens inside the same card under a thin line and Or hops as it opens, shuts its eyes for the password
 * and is sad for an error; it smiles when a link is sent and cheers when the address is verified.
 */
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
  /** What Or is told: how many times something went wrong on this page, how many times the fix opened, and what its form says. */
  const [failures, setFailures] = useState(0);
  const [opened, setOpened] = useState(0);
  const [fix, setFix] = useState({ failed: false });
  /** What went wrong inside the fix form, summed over its openings: a count that only ever goes up, so Or's sink is not replayed by a form that opens again. */
  const [fixFailures, setFixFailures] = useState(0);
  const seenInForm = useRef(0);
  const handleProblem = useCallback(
    (problem: { readonly failed: boolean; readonly failures: number }) => {
      setFix((now) => (now.failed === problem.failed ? now : { failed: problem.failed }));
      if (problem.failures > seenInForm.current) {
        setFixFailures((count) => count + problem.failures - seenInForm.current);
      }
      seenInForm.current = problem.failures;
    },
    [],
  );
  /** The form went away (closed or fixed): what it said about itself goes with it. */
  const forgetForm = () => {
    seenInForm.current = 0;
    setFix({ failed: false });
  };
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
      .catch((error: unknown) => {
        setFailures((count) => count + 1);
        setRedemption({ status: 'failed', message: describeError(error) });
      });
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
      setFailures((count) => count + 1);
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
    forgetForm();
    setRedemption({ status: 'idle' });
    setNotice({ tone: 'success', text: `הכתובת עודכנה. שלחנו קישור אימות אל ${email}` });
    setCooldown(RESEND_COOLDOWN_SECONDS);
  };

  const verified = user.emailVerified || redemption.status === 'verified';
  const failed =
    redemption.status === 'failed' || notice?.tone === 'error' || (fixing && fix.failed);
  const mood = verified ? 'cheer' : failed ? 'sad' : notice?.tone === 'success' ? 'happy' : 'calm';

  if (verified) {
    return (
      <SignInPage title="אימות אימייל" mood={mood} pulse={failures}>
        <Alert tone="success">האימייל אומת בהצלחה</Alert>
        <Link to="/" className={buttonClassName('primary', 'w-full')}>
          המשך
        </Link>
      </SignInPage>
    );
  }

  return (
    <SignInPage title="אימות אימייל" mood={mood} pulse={failures + fixFailures} hop={opened}>
      {redemption.status === 'verifying' && <Alert tone="info">מאמתים את הקישור…</Alert>}
      {redemption.status === 'failed' && <Alert tone="error">{redemption.message}</Alert>}

      <div className="flex flex-col gap-3">
        <p>
          שלחנו קישור אימות אל <Address>{user.email}</Address>. פתחו אותו מהדפדפן הזה, כשאתם מחוברים
          לחשבון.
        </p>
        <p className="text-small text-muted">
          לא הגיע? בדקו בתיקיית הספאם, או בקשו קישור חדש. הקישור תקף ל־24 שעות.
        </p>
      </div>

      {notice !== undefined && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {fixing ? (
        <FixEmailForm
          currentEmail={user.email}
          onFixed={handleFixed}
          onCancel={() => {
            setFixing(false);
            forgetForm();
          }}
          onProblem={handleProblem}
        />
      ) : (
        <div className="flex flex-col items-center gap-1">
          <Button
            variant="outline"
            onClick={handleResend}
            loading={sending}
            disabled={counting || redemption.status === 'verifying'}
            className="w-full"
          >
            {counting ? `אפשר לבקש שוב בעוד ${cooldown} שניות` : 'שליחת קישור חדש'}
          </Button>
          <TextButton
            ref={trigger}
            aria-disabled={redemption.status === 'verifying' || undefined}
            onClick={() => {
              setNotice(undefined);
              setOpened((count) => count + 1);
              setFixing(true);
            }}
          >
            הכתובת שגויה?
          </TextButton>
        </div>
      )}
    </SignInPage>
  );
};
