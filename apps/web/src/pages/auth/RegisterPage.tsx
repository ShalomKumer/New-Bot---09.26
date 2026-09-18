import { useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { GoogleSignInButton, OrDivider } from '../../components/GoogleSignInButton.js';
import { Input } from '../../components/Input.js';
import { Layout } from '../../components/Layout.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { invalidFieldsOf } from './fieldErrors.js';
import {
  PASSWORD_MIN_LENGTH,
  validateDisplayName,
  validateEmail,
  validateNewPassword,
  validatePasswordConfirmation,
} from './validation.js';

type Field = 'displayName' | 'email' | 'password' | 'confirmation';
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string | undefined>>;

const EMPTY: Values = { displayName: '', email: '', password: '', confirmation: '' };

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
  const navigate = useNavigate();
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<ReactNode>(null);
  const [submitting, setSubmitting] = useState(false);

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

    const nextErrors = validate(values);
    if (hasErrors(nextErrors)) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await register({
        displayName: values.displayName.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      navigate('/verify-email', { replace: true });
    } catch (error) {
      setSubmitting(false);
      showFailure(error);
    }
  };

  return (
    <Layout title="הרשמה">
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {formError !== null && <Alert tone="error">{formError}</Alert>}

        <Input
          label="שם"
          name="displayName"
          autoComplete="name"
          value={values.displayName}
          onChange={update('displayName')}
          error={errors.displayName}
          disabled={submitting}
        />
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
          disabled={submitting}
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
          disabled={submitting}
        />
        <Input
          label="אימות סיסמה"
          type="password"
          name="confirmation"
          autoComplete="new-password"
          value={values.confirmation}
          onChange={update('confirmation')}
          error={errors.confirmation}
          disabled={submitting}
        />

        <Button type="submit" loading={submitting} className="mt-1 w-full">
          הרשמה
        </Button>
      </form>

      <OrDivider />
      <GoogleSignInButton />

      <p className="text-center text-sm text-neutral-600 dark:text-neutral-400">
        כבר יש לך חשבון?{' '}
        <Link
          to="/login"
          className="font-medium text-blue-600 underline-offset-4 hover:underline dark:text-blue-400"
        >
          להתחברות
        </Link>
      </p>
    </Layout>
  );
};
