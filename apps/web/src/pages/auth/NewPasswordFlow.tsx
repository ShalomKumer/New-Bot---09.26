import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button, buttonClassName } from '../../components/Button.js';
import { Input } from '../../components/Input.js';
import { TwoFactorCodeInput } from '../../components/TwoFactorCodeInput.js';
import { Layout } from '../../components/Layout.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../hooks/focusPageHeading.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import {
  normalizeTwoFactorCode,
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
  validatePasswordConfirmation,
  validateSecondFactor,
} from './validation.js';

type Field = 'password' | 'confirmation' | 'twoFactorCode';
type Errors = Partial<Record<Field, string | undefined>>;
/** `dead`: the link is missing, wrong, expired or used - nothing here can work any more. */
type Stage = 'form' | 'done' | 'dead';

/** The link carries its token in the fragment, which no server - ours, a CDN, a proxy - ever sees. */
const tokenOfHash = (hash: string): string | null =>
  new URLSearchParams(hash.replace(/^#/, '')).get('token');

export interface NewPasswordFlowProps {
  readonly title: string;
  /** A paragraph above the form: what the person is about to do. */
  readonly intro?: string;
  readonly submitLabel: string;
  /** Sets the password with the emailed token. Resolves when every session of the account has ended. */
  readonly redeem: (token: string, password: string, twoFactorCode?: string) => Promise<void>;
  /** The API's code for a link that is wrong, expired or used: nothing on this page can work then. */
  readonly deadCode: string;
  readonly deadMessage: string;
  readonly deadAction: { readonly to: string; readonly label: string };
  readonly doneMessage: string;
  /** A page-specific sentence for an error the shared messages do not word well enough. */
  readonly failureMessage?: (error: unknown) => string | undefined;
}

/**
 * The page an emailed link opens to choose a new password: the reset link, and the "this was not me"
 * link of an email change. It is NOT behind a sign-in (whoever lost the account cannot sign in) and
 * not behind the guest guard either: someone who is signed in elsewhere in this browser must still be
 * able to use the link.
 */
export const NewPasswordFlow = ({
  title,
  intro,
  submitLabel,
  redeem,
  deadCode,
  deadMessage,
  deadAction,
  doneMessage,
  failureMessage,
}: NewPasswordFlowProps) => {
  const { user, logout } = useAuth();
  const announce = useAnnounce();
  const location = useLocation();
  const navigate = useNavigate();

  // Captured once, then taken out of the address bar and the history entry.
  const [token] = useState(() => tokenOfHash(location.hash));
  const cleared = useRef(false);
  const [stage, setStage] = useState<Stage>(token === null ? 'dead' : 'form');
  const firstStage = useRef(stage);

  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  // The page cannot know whether the account has two-factor on; the API says so (and the link is
  // not spent), and the field appears.
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  useEffect(() => {
    if (token === null || cleared.current) return;
    cleared.current = true;
    navigate(location.pathname, { replace: true });
  }, [token, navigate, location.pathname]);

  // The form is replaced by the outcome: hand the focus to the page, not to nowhere. (Not on load.)
  useEffect(() => {
    if (stage !== firstStage.current) focusPageHeading();
  }, [stage]);

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setTwoFactorCode('');
    setErrors((current) => ({ ...current, twoFactorCode: undefined }));
  };

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'password') setPassword(value);
    else if (field === 'twoFactorCode') setTwoFactorCode(value);
    else setConfirmation(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    if (
      (error instanceof ApiError && error.code === deadCode) ||
      invalidFieldsOf(error).has('token')
    ) {
      setStage('dead');
      return;
    }
    if (error instanceof ApiError && error.code === 'TWO_FACTOR_CODE_REQUIRED') {
      setNeedsCode(true);
      setFormError(describeError(error));
      return;
    }
    if (error instanceof ApiError && error.code === 'INVALID_TWO_FACTOR_CODE') {
      setNeedsCode(true);
      setErrors({ twoFactorCode: describeError(error) });
      focusFirstInvalid();
      return;
    }
    if (invalidFieldsOf(error).has('password')) {
      // The only rule the page cannot check itself: it does not know the account's address.
      setErrors({ password: 'הסיסמה אינה עומדת בדרישות. אסור שתכיל את כתובת האימייל של החשבון' });
      focusFirstInvalid();
      return;
    }
    setFormError(failureMessage?.(error) ?? describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || token === null) return;
    setFormError(undefined);

    const next: Errors = {
      password: validateNewPassword(password, ''),
      confirmation: validatePasswordConfirmation(password, confirmation),
      ...(needsCode ? { twoFactorCode: validateSecondFactor(twoFactorCode, backup) } : {}),
    };
    if (Object.values(next).some((message) => message !== undefined)) {
      setErrors(next);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      if (needsCode) {
        await redeem(token, password, normalizeTwoFactorCode(twoFactorCode));
      } else {
        await redeem(token, password);
      }
      // The API ended every session, this browser's included: do not keep showing a signed-in user.
      if (user !== null) await logout().catch(() => undefined);
      setStage('done');
      announce(doneMessage);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout title={title}>
      {stage === 'dead' && (
        <>
          <Alert tone="error">{deadMessage}</Alert>
          <Link to={deadAction.to} className={buttonClassName('primary', 'w-full')}>
            {deadAction.label}
          </Link>
        </>
      )}

      {stage === 'done' && (
        <>
          <Alert tone="success" silent>
            {doneMessage}.
          </Alert>
          <Link to="/login" className={buttonClassName('primary', 'w-full')}>
            להתחברות
          </Link>
        </>
      )}

      {stage === 'form' && (
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
          {formError !== undefined && <Alert tone="error">{formError}</Alert>}
          {intro !== undefined && <p className="text-ink">{intro}</p>}

          <Input
            label="סיסמה חדשה"
            type="password"
            name="password"
            autoComplete="new-password"
            hint={`לפחות ${PASSWORD_MIN_LENGTH} תווים`}
            value={password}
            onChange={update('password')}
            error={errors.password}
            readOnly={submitting}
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
          {needsCode && (
            <TwoFactorCodeInput
              value={twoFactorCode}
              onChange={update('twoFactorCode')}
              error={errors.twoFactorCode}
              hint="הקוד שמוצג עכשיו באפליקציית האימות"
              readOnly={submitting}
              autoFocus
              backup={backup}
              onBackupChange={changeBackup}
            />
          )}

          <Button type="submit" loading={submitting} className="mt-1 w-full">
            {submitLabel}
          </Button>
        </form>
      )}
    </Layout>
  );
};
