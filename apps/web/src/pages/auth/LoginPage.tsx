import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { isTwoFactorRequired } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { GoogleButton } from '../../dna/auth/GoogleButton.js';
import { OrDivider } from '../../dna/auth/OrDivider.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { validateEmail } from '../../lib/validation/email.js';
import { validateExistingPassword } from '../../lib/validation/password.js';
import { returnPathOf } from '../../lib/returnPath.js';
import { describeGoogleError } from './googleErrors.js';

type Field = 'email' | 'password';
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string | undefined>>;

const SERVER_FIELD_MESSAGES: Readonly<Record<Field, string>> = {
  email: 'כתובת האימייל אינה תקינה',
  password: 'הסיסמה אינה תקינה',
};

/** The message of each field of the form that fails its rule; a field that passes has none. */
const validate = (values: Values): Errors => ({
  email: validateEmail(values.email),
  password: validateExistingPassword(values.password),
});

/** Whether any field of the form has a message. */
const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);

/**
 * The sign-in page (docs/design/auth.md): the card with Or, Continue with Google, and the form for the address and the password, open
 * from the start (a person who signs in with a password should not press once more every time, and some password managers fill only
 * the fields that are there at load). Or is sad for as long as an error is shown, and plays it again for each new one.
 */
export const LoginPage = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [values, setValues] = useState<Values>({ email: '', password: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(() =>
    describeGoogleError(searchParams.get('error')),
  );
  const [submitting, setSubmitting] = useState(false);
  /** How many times something went wrong: Or plays its sink again for each. */
  const [failures, setFailures] = useState(0);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    setFailures((count) => count + 1);
    const invalid = invalidFieldsOf(error);
    const next: Errors = {};
    for (const field of ['email', 'password'] as const) {
      if (invalid.has(field)) next[field] = SERVER_FIELD_MESSAGES[field];
    }
    if (hasErrors(next)) {
      setErrors(next);
      return;
    }
    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const nextErrors = validate(values);
    if (hasErrors(nextErrors)) {
      setErrors(nextErrors);
      setFailures((count) => count + 1);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      const result = await login({ email: values.email.trim(), password: values.password });
      if (isTwoFactorRequired(result)) {
        // The password was right; the code is the other half. Where to return to travels along.
        navigate('/login/2fa', { replace: true, state: location.state });
        return;
      }
      const fallback = result.emailVerified ? '/' : '/verify-email';
      navigate(returnPathOf(location.state) ?? fallback, { replace: true });
    } catch (error) {
      setSubmitting(false);
      showFailure(error);
      focusFirstInvalid();
    }
  };

  const failed = formError !== undefined || hasErrors(errors);

  return (
    <SignInPage title="התחברות" mood={failed ? 'sad' : 'calm'} pulse={failures}>
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      <GoogleButton />
      <OrDivider />

      <form
        ref={formRef}
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col gap-(--sp-field)"
      >
        <Input
          label="אימייל"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          value={values.email}
          onChange={update('email')}
          error={errors.email}
          readOnly={submitting}
        />
        <Input
          label="סיסמה"
          type="password"
          name="password"
          autoComplete="current-password"
          value={values.password}
          onChange={update('password')}
          error={errors.password}
          readOnly={submitting}
        />

        <Link to="/forgot-password" className={`${inlineLinkClassName} self-start text-label`}>
          שכחתי סיסמה
        </Link>

        <Button type="submit" loading={submitting} className="w-full">
          התחברות
        </Button>
      </form>

      <p className="text-center text-small text-muted">
        אין לך חשבון?{' '}
        <Link to="/register" className={inlineLinkClassName}>
          להרשמה
        </Link>
      </p>
      {/* The people who cannot get in are the ones who most need to find help or write to us. */}
      <p className="text-center text-small text-muted">
        לא מצליחים להיכנס?{' '}
        <Link to="/help" className={inlineLinkClassName}>
          מה אפשר לעשות
        </Link>
      </p>
    </SignInPage>
  );
};
