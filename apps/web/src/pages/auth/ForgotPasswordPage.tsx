import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useCooldown } from '../../hooks/useCooldown.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { validateEmail } from '../../lib/validation/email.js';

/** Mirrors the API's per-account cooldown between two reset emails. */
export const RESET_REQUEST_COOLDOWN_SECONDS = 60;

/** The link back to the sign-in page. */
const backToLogin = (
  <p className="text-center text-sm text-ink-muted">
    <Link to="/login" className="font-medium text-accent underline-offset-4 hover:underline">
      חזרה להתחברות
    </Link>
  </p>
);

/**
 * Asks for a reset email. Whatever the address, the answer is the same: the API never says whether
 * there is an account, so neither does this page - "if there is one, we sent a link".
 */
export const ForgotPasswordPage = () => {
  const { requestPasswordReset } = useAuth();
  const announce = useAnnounce();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | undefined>(undefined);
  const { remaining, counting, start } = useCooldown();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  // The form is replaced by the confirmation: hand the focus to the page, not to nowhere.
  useEffect(() => {
    if (sentTo !== undefined) focusPageHeading();
  }, [sentTo]);

  const send = async (address: string) => {
    if (submitting) return;
    setFormError(undefined);
    setSubmitting(true);
    try {
      await requestPasswordReset(address);
      setSentTo(address);
      start(RESET_REQUEST_COOLDOWN_SECONDS);
      announce(`אם יש חשבון עם הכתובת ${address}, שלחנו אליה קישור לאיפוס הסיסמה`);
    } catch (error) {
      if (invalidFieldsOf(error).has('email')) {
        setFieldError('כתובת האימייל אינה תקינה');
        focusFirstInvalid();
      } else {
        setFormError(describeError(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const problem = validateEmail(email);
    if (problem !== undefined) {
      setFieldError(problem);
      focusFirstInvalid();
      return;
    }
    await send(email.trim());
  };

  const update = (event: ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value);
    setFieldError(undefined);
  };

  return (
    <Layout title="איפוס סיסמה">
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      {sentTo === undefined ? (
        <>
          <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
            <p className="text-ink">
              הזינו את האימייל של החשבון, ונשלח אליו קישור לבחירת סיסמה חדשה.
            </p>
            <Input
              label="אימייל"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={update}
              error={fieldError}
              readOnly={submitting}
            />
            <Button type="submit" loading={submitting} className="mt-1 w-full">
              שליחת קישור
            </Button>
          </form>
          {backToLogin}
        </>
      ) : (
        <>
          <Alert tone="success" silent>
            אם יש חשבון עם הכתובת{' '}
            <strong dir="ltr" className="font-medium">
              {sentTo}
            </strong>
            , שלחנו אליה קישור לאיפוס הסיסמה.
          </Alert>
          <p className="text-sm text-ink-muted">
            הקישור תקף לשעה אחת ועובד פעם אחת. לא הגיע? בדקו בתיקיית הספאם, או בקשו קישור חדש.
          </p>
          <Button
            variant="secondary"
            onClick={() => void send(sentTo)}
            loading={submitting}
            disabled={counting}
            className="w-full"
          >
            {counting ? `אפשר לבקש שוב בעוד ${remaining} שניות` : 'שליחת קישור חדש'}
          </Button>
          {backToLogin}
        </>
      )}
    </Layout>
  );
};
