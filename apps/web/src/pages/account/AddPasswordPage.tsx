import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { describeAddPasswordError } from '../auth/googleErrors.js';
import {
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
  validatePasswordConfirmation,
} from '../../lib/validation/password.js';

/**
 * loading: asking the API how this account signs in.
 * form: choosing the password.
 * reauth: Google has to be shown again first - nothing here can work until it is.
 * has-password: the account has one already (so there is nothing to add).
 * done / failed: the outcomes.
 */
type Stage = 'loading' | 'form' | 'reauth' | 'has-password' | 'done' | 'failed';
type Field = 'password' | 'confirmation';
type Errors = Partial<Record<Field, string | undefined>>;

const DONE_MESSAGE = 'הסיסמה נוספה. כל ההתחברויות האחרות נותקו, והדפדפן הזה נשאר מחובר';

/**
 * Where a Google-only account chooses its first password: right after it registers (`from=register`)
 * and from the "סיסמה" card of the account page (`from=account`, after a second round trip to
 * Google). The page cannot see the proof the API wants (an httpOnly cookie): it just tries, and the
 * API's `REAUTH_REQUIRED` sends the person through Google again.
 */
export const AddPasswordPage = () => {
  const { user, account, addPassword, googleAddPasswordUrl } = useAuth();
  const announce = useAnnounce();
  const [params] = useSearchParams();
  const fromRegistration = params.get('from') === 'register';
  // A code the Google callback brought back; shown, then the person starts the round trip again.
  const callbackError = describeAddPasswordError(params.get('error'));
  const callbackCode = params.get('error');

  // The context hands out new functions whenever the user changes: load once, not on each of them.
  const load = useRef(account);
  useEffect(() => {
    load.current = account;
  });

  const [stage, setStage] = useState<Stage>('loading');
  // Why Google has to be shown again: what the callback brought back, or what the API said.
  // Asking again is not a failure when the person only stepped back or the proof ran out: say it
  // quietly (an information note), and keep the red alert for what actually went wrong.
  const [reauthMessage, setReauthMessage] = useState<string | undefined>(callbackError);
  const [reauthQuiet, setReauthQuiet] = useState(callbackCode === 'cancelled');
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  const firstStage = useRef<Stage | null>(null);

  useEffect(() => {
    let cancelled = false;
    load
      .current()
      .then((summary) => {
        if (cancelled) return;
        setLoadError(undefined);
        if (summary.signIn.password || callbackCode === 'password_already_set') {
          setStage('has-password');
        } else {
          setStage(callbackError !== undefined ? 'reauth' : 'form');
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(describeError(error));
        setStage('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, callbackError, callbackCode]);

  // The form is replaced by an outcome: hand the focus to the page, not to nowhere. (Not on load.)
  useEffect(() => {
    if (stage === 'loading') return;
    if (firstStage.current === null) {
      firstStage.current = stage;
      return;
    }
    if (stage !== firstStage.current) focusPageHeading();
  }, [stage]);

  if (user === null) return null;

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'password') setPassword(value);
    else setConfirmation(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'REAUTH_REQUIRED') {
      setReauthMessage(describeError(error));
      setReauthQuiet(true);
      setStage('reauth');
      return;
    }
    if (error instanceof ApiError && error.code === 'ACCOUNT_CHANGED') {
      // The proof was spent by the try that lost: a retry could only be refused, so go back to Google.
      setReauthMessage('החשבון השתנה בזמן הפעולה, ולכן צריך לאמת שוב את החשבון מול Google');
      setReauthQuiet(true);
      setStage('reauth');
      return;
    }
    if (error instanceof ApiError && error.code === 'PASSWORD_ALREADY_SET') {
      setStage('has-password');
      return;
    }
    if (invalidFieldsOf(error).has('newPassword')) {
      // Whatever the page's own checks missed - the address inside the password: the API decides.
      setErrors({ password: 'הסיסמה אינה עומדת בדרישות. אסור שתכיל את כתובת האימייל של החשבון' });
      focusFirstInvalid();
      return;
    }
    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const next: Errors = {
      password: validateNewPassword(password, user.email),
      confirmation: validatePasswordConfirmation(password, confirmation),
    };
    if (Object.values(next).some((message) => message !== undefined)) {
      setErrors(next);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      await addPassword(password);
      setStage('done');
      announce(DONE_MESSAGE);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  const skip = (
    <Link
      to={fromRegistration ? '/' : '/account'}
      className={buttonClassName('secondary', 'w-full')}
    >
      {fromRegistration ? 'אחר כך' : 'ביטול'}
    </Link>
  );

  return (
    <Layout title="הוספת סיסמה">
      {stage === 'loading' && <LoadingState />}

      {stage === 'failed' && (
        <>
          <Alert tone="error">{loadError}</Alert>
          <Button
            variant="secondary"
            onClick={() => {
              setStage('loading');
              setAttempt((current) => current + 1);
            }}
            className="w-full"
          >
            נסו שוב
          </Button>
        </>
      )}

      {stage === 'has-password' && (
        <>
          <Alert tone="info">לחשבון הזה כבר יש סיסמה. אפשר לשנות אותה בעמוד החשבון.</Alert>
          <Link to="/account" className={buttonClassName('primary', 'w-full')}>
            לחשבון שלי
          </Link>
        </>
      )}

      {stage === 'reauth' && (
        <>
          <Alert tone={reauthQuiet ? 'info' : 'error'}>{reauthMessage}</Alert>
          <a href={googleAddPasswordUrl} className={buttonClassName('primary', 'w-full')}>
            אימות מחדש מול Google
          </a>
          {skip}
        </>
      )}

      {stage === 'done' && (
        <>
          <Alert tone="success" silent>
            {DONE_MESSAGE}.
          </Alert>
          <Link
            to={fromRegistration ? '/' : '/account'}
            className={buttonClassName('primary', 'w-full')}
          >
            {fromRegistration ? 'להמשך' : 'לחשבון שלי'}
          </Link>
        </>
      )}

      {stage === 'form' && (
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
          <p className="text-ink-muted">
            {fromRegistration ? 'נרשמתם עם Google. ' : ''}
            סיסמה מאפשרת להתחבר גם עם כתובת האימייל, בלי Google.
          </p>
          {formError !== undefined && <Alert tone="error">{formError}</Alert>}

          {/* So a password manager saves the new password for THIS account. Invisible and out of the
              tab order: the address is not something to edit here. */}
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={user.email}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />
          <Input
            label="סיסמה"
            type="password"
            name="password"
            autoComplete="new-password"
            hint={`לפחות ${PASSWORD_MIN_LENGTH} תווים`}
            value={password}
            onChange={update('password')}
            error={errors.password}
            readOnly={submitting}
            autoFocus
          />
          <Input
            label="אימות סיסמה"
            type="password"
            name="confirmation"
            autoComplete="new-password"
            value={confirmation}
            onChange={update('confirmation')}
            error={errors.confirmation}
            readOnly={submitting}
          />

          <div className="flex flex-col gap-3">
            <Button type="submit" loading={submitting} className="w-full">
              שמירת הסיסמה
            </Button>
            {skip}
          </div>
        </form>
      )}
    </Layout>
  );
};
