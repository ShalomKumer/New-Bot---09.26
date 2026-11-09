import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, isClaimSent } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { EmailInput } from '../../components/form/EmailInput.js';
import { EmailOption } from '../../components/form/EmailOption.js';
import { GoogleSignInButton, OrDivider } from '../../components/auth/GoogleSignInButton.js';
import { Input } from '../../components/ui/Input.js';
import { AccountDocumentsCheckbox } from '../../components/form/LegalCheckboxes.js';
import { Layout } from '../../components/layout/Layout.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useCooldown } from '../../hooks/useCooldown.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { shownAccountVersions } from '../../legal/documents.js';
import {
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
  validatePasswordConfirmation,
} from '../../lib/validation/password.js';
import { validateDisplayName } from '../../lib/validation/displayName.js';
import { validateEmail } from '../../lib/validation/email.js';

type Field = 'displayName' | 'email' | 'password' | 'confirmation';
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string | undefined>>;

const EMPTY: Values = { displayName: '', email: '', password: '', confirmation: '' };

/** Mirrors the API's cooldown between two address-claim mails to the same address. */
export const ADDRESS_CLAIM_COOLDOWN_SECONDS = 60;

const LEGAL_ERROR = 'יש לאשר את תנאי השימוש ואת מדיניות הפרטיות כדי להירשם';

/** What to say when the API rejects a field the client had accepted. */
const SERVER_FIELD_MESSAGES: Readonly<Record<'displayName' | 'email' | 'password', string>> = {
  displayName: 'השם אינו תקין',
  email: 'כתובת האימייל אינה תקינה',
  password: 'הסיסמה אינה עומדת בדרישות',
};

const validate = (values: Values): Errors => ({
  displayName: validateDisplayName(values.displayName),
  email: validateEmail(values.email),
  password: validateNewPassword(values.password, values.email),
  confirmation: validatePasswordConfirmation(values.password, values.confirmation),
});

const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);

export const RegisterPage = () => {
  const { register } = useAuth();
  const announce = useAnnounce();
  const navigate = useNavigate();
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [agreed, setAgreed] = useState(false);
  const [legalError, setLegalError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<ReactNode>(null);
  const [submitting, setSubmitting] = useState(false);
  /** The address a claim link went to: it is held by an account that never verified it. */
  const [claimSentTo, setClaimSentTo] = useState<string | undefined>(undefined);
  /** The person came back from the notice to the form: it opens at once, with what was typed. */
  const [backToForm, setBackToForm] = useState(false);
  const { remaining, counting, start } = useCooldown();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  // The form is replaced by the notice: hand the focus to the page, not to nowhere.
  useEffect(() => {
    if (claimSentTo !== undefined) focusPageHeading();
  }, [claimSentTo]);

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      for (const field of ['displayName', 'email', 'password'] as const) {
        if (invalid.has(field)) next[field] = SERVER_FIELD_MESSAGES[field];
      }
      setErrors(next);
      if (hasErrors(next)) return;
    }

    if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') {
      setFormError(
        <>
          {describeError(error)}.{' '}
          <Link to="/login" className="font-medium underline underline-offset-4">
            להתחברות
          </Link>
        </>,
      );
      return;
    }

    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    const nextErrors = validate(values);
    const missingLegal = !agreed;
    if (hasErrors(nextErrors) || missingLegal) {
      setErrors(nextErrors);
      setLegalError(missingLegal ? LEGAL_ERROR : undefined);
      focusFirstInvalid();
      return;
    }

    await send();
  };

  /** Registers with what is in the form; a held address is answered with a link instead of an account. */
  const send = async () => {
    setFormError(null);
    setSubmitting(true);
    try {
      const result = await register({
        displayName: values.displayName.trim(),
        email: values.email.trim(),
        password: values.password,
        // The versions on this screen, which the box above was ticked for.
        legal: shownAccountVersions(),
      });
      if (isClaimSent(result)) {
        const address = values.email.trim();
        setClaimSentTo(address);
        start(ADDRESS_CLAIM_COOLDOWN_SECONDS);
        announce(`הכתובת ${address} רשומה בחשבון שלא אומת. שלחנו אליה קישור לפתיחת חשבון`);
        setSubmitting(false);
        return;
      }
      navigate('/verify-email', { replace: true });
    } catch (error) {
      setSubmitting(false);
      // A new link asked for from the notice: the form is not on the page, so only a message can say what went wrong.
      if (claimSentTo !== undefined) {
        setFormError(describeError(error));
        return;
      }
      showFailure(error);
      focusFirstInvalid();
    }
  };

  return (
    <Layout title="הרשמה">
      {formError !== null && <Alert tone="error">{formError}</Alert>}

      {claimSentTo !== undefined ? (
        <>
          <Alert tone="success" silent>
            הכתובת{' '}
            <strong dir="ltr" className="font-medium">
              {claimSentTo}
            </strong>{' '}
            כבר רשומה בחשבון שלא אומת, ולכן עוד לא פתחנו חשבון חדש. שלחנו אליה קישור.
          </Alert>
          <p className="text-sm text-ink-muted">
            אם הכתובת שלכם: פתחו את הקישור, בחרו שם וסיסמה, ונפתח לכם חשבון חדש עליה. החשבון שלא
            אומת יימחק. הקישור תקף לשעה אחת ועובד פעם אחת. לא הגיע? בדקו בתיקיית הספאם, או בקשו
            קישור חדש.
          </p>
          <Button
            variant="secondary"
            onClick={() => void send()}
            loading={submitting}
            disabled={counting}
            className="w-full"
          >
            {counting ? `אפשר לבקש שוב בעוד ${remaining} שניות` : 'שליחת קישור חדש'}
          </Button>
          <div className="flex justify-center">
            <TextButton
              disabled={submitting}
              onClick={() => {
                setBackToForm(true);
                setClaimSentTo(undefined);
              }}
            >
              זו לא הכתובת שלי? חזרה לטופס
            </TextButton>
          </div>
        </>
      ) : (
        <>
          <GoogleSignInButton />
          <OrDivider />

          <EmailOption defaultOpen={backToForm}>
            <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
              <Input
                label="שם"
                name="displayName"
                autoComplete="name"
                value={values.displayName}
                onChange={update('displayName')}
                error={errors.displayName}
                readOnly={submitting}
                autoFocus
              />
              <EmailInput
                label="אימייל"
                name="email"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                value={values.email}
                onChange={update('email')}
                onAcceptSuggestion={(address) => {
                  setValues((current) => ({ ...current, email: address }));
                  setErrors((current) => ({ ...current, email: undefined }));
                }}
                error={errors.email}
                readOnly={submitting}
              />
              <Input
                label="סיסמה"
                type="password"
                name="password"
                autoComplete="new-password"
                hint={`לפחות ${PASSWORD_MIN_LENGTH} תווים`}
                value={values.password}
                onChange={update('password')}
                error={errors.password}
                readOnly={submitting}
              />
              <Input
                label="אימות סיסמה"
                type="password"
                name="confirmation"
                autoComplete="new-password"
                value={values.confirmation}
                onChange={update('confirmation')}
                error={errors.confirmation}
                readOnly={submitting}
              />
              <AccountDocumentsCheckbox
                documents={['terms', 'privacy']}
                name="legal"
                checked={agreed}
                onChange={(event) => {
                  setAgreed(event.target.checked);
                  setLegalError(undefined);
                }}
                error={legalError}
                locked={submitting}
              />

              <Button
                type="submit"
                variant="secondary"
                loading={submitting}
                className="mt-1 w-full"
              >
                הרשמה
              </Button>
            </form>
          </EmailOption>
        </>
      )}

      <p className="text-center text-sm text-ink-muted">
        כבר יש לך חשבון?{' '}
        <Link to="/login" className="font-medium text-accent underline-offset-4 hover:underline">
          להתחברות
        </Link>
      </p>
    </Layout>
  );
};
