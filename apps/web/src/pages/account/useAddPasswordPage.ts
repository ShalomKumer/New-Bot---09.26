import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { describeAddPasswordError } from '../auth/googleErrors.js';
import {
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
export const DONE_MESSAGE = 'הסיסמה נוספה. כל ההתחברויות האחרות נותקו, והדפדפן הזה נשאר מחובר';

/**
 * The state of adding a first password to a Google-only account: finding out how it signs in,
 * the form and its checks, and sending the person back through Google when the API asks. Null
 * when nobody is signed in.
 */
export const useAddPasswordPage = () => {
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

  return {
    user,
    googleAddPasswordUrl,
    fromRegistration,
    stage,
    setStage,
    reauthMessage,
    reauthQuiet,
    loadError,
    setAttempt,
    password,
    confirmation,
    errors,
    formError,
    submitting,
    formRef,
    update,
    handleSubmit,
  };
};
