import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { isTwoFactorRequired } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { EmailOption } from '../../components/form/EmailOption.js';
import { GoogleSignInButton, OrDivider } from '../../components/auth/GoogleSignInButton.js';
import { returnPathOf } from '../../components/auth/guards.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { describeGoogleError } from './googleErrors.js';
import { validateEmail } from '../../lib/validation/email.js';
import { validateExistingPassword } from '../../lib/validation/password.js';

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

/** The sign-in page: the form for the address and the password. */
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
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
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

  return (
    <Layout title="התחברות">
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      <GoogleSignInButton />
      <OrDivider />

      <EmailOption>
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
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
            autoFocus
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

          <Link
            to="/forgot-password"
            className="-mt-2 -ms-3 inline-flex h-9 items-center self-start rounded-full px-3 text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent"
          >
            שכחתי סיסמה
          </Link>

          <Button type="submit" variant="secondary" loading={submitting} className="w-full">
            התחברות
          </Button>
        </form>
      </EmailOption>

      <p className="text-center text-sm text-ink-muted">
        אין לך חשבון?{' '}
        <Link to="/register" className="font-medium text-accent underline-offset-4 hover:underline">
          להרשמה
        </Link>
      </p>
      {/* The people who cannot get in are the ones who most need to find help or write to us. */}
      <p className="text-center text-sm text-ink-muted">
        לא מצליחים להיכנס?{' '}
        <Link to="/help" className="font-medium text-accent underline-offset-4 hover:underline">
          מה אפשר לעשות
        </Link>
      </p>
    </Layout>
  );
};
