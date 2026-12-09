import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { MailIcon } from '../../dna/icons/icons.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { Address } from '../../dna/ui/Address.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useBotCheck } from '../../lib/botCheck/useBotCheck.js';
import { BotCheckBox } from '../../dna/form/BotCheckBox.js';
import { useCooldown } from '../../hooks/useCooldown.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { validateEmail } from '../../lib/validation/email.js';

/** Mirrors the API's per-account cooldown between two reset emails. */
export const RESET_REQUEST_COOLDOWN_SECONDS = 60;

/** The link back to the sign-in page. */
const backToLogin = (
  <p className="text-center text-small text-muted">
    <Link to="/login" className={inlineLinkClassName}>
      חזרה להתחברות
    </Link>
  </p>
);

/**
 * Asks for a reset email. Whatever the address, the answer is the same: the API never says whether
 * there is an account, so neither does this page - "if there is one, we sent a link" - and so the answer
 * carries a letter, not a tick, and Or stays calm (docs/design/auth.md, page 3, and rules 6 and 9). The
 * address stands out, and "הכתובת שגויה? חזרה לטופס" puts it back in the field to be fixed.
 */
export const ForgotPasswordPage = () => {
  const { requestPasswordReset } = useAuth();
  const announce = useAnnounce();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | undefined>(undefined);
  /** The person came back from the answer to fix the address: the field takes the focus. */
  const [returned, setReturned] = useState(false);
  /** How many times something went wrong: Or plays its sink again for each. */
  const [failures, setFailures] = useState(0);
  const { remaining, counting, start } = useCooldown();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  /** The check that keeps bots out of the form (docs/bot-check.md): drawn in the form and in the answer, wherever the button is. */
  const botCheck = useBotCheck('password-reset');

  // The form is replaced by the confirmation: hand the focus to the page, not to nowhere.
  useEffect(() => {
    if (sentTo !== undefined) focusPageHeading();
  }, [sentTo]);

  const send = async (address: string) => {
    if (submitting) return;
    setFormError(undefined);
    setSubmitting(true);
    try {
      await botCheck.withProof((proof) => requestPasswordReset(address, proof));
      setSentTo(address);
      start(RESET_REQUEST_COOLDOWN_SECONDS);
      announce(`אם יש חשבון עם הכתובת ${address}, שלחנו אליה קישור לאיפוס הסיסמה`);
    } catch (error) {
      setFailures((count) => count + 1);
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
      setFailures((count) => count + 1);
      focusFirstInvalid();
      return;
    }
    await send(email.trim());
  };

  const update = (event: ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value);
    setFieldError(undefined);
  };

  const failed = formError !== undefined || fieldError !== undefined;

  return (
    <SignInPage title="איפוס סיסמה" mood={failed ? 'sad' : 'calm'} pulse={failures}>
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      {sentTo === undefined ? (
        <>
          <form
            ref={formRef}
            noValidate
            onSubmit={handleSubmit}
            className="flex flex-col gap-(--sp-field)"
          >
            <p>הזינו את האימייל של החשבון, ונשלח אליו קישור לבחירת סיסמה חדשה.</p>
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
              autoFocus={returned}
            />
            <BotCheckBox control={botCheck} />
            <Button type="submit" loading={submitting} className="mt-1 w-full">
              שליחת קישור
            </Button>
          </form>
          {backToLogin}
        </>
      ) : (
        <>
          <Alert tone="info" icon={MailIcon} silent>
            אם יש חשבון עם הכתובת <Address>{sentTo}</Address>, שלחנו אליה קישור לאיפוס הסיסמה.
          </Alert>
          <p className="text-small text-muted">
            הקישור תקף לשעה אחת ועובד פעם אחת. לא הגיע? בדקו בתיקיית הספאם, או בקשו קישור חדש.
          </p>
          <BotCheckBox control={botCheck} />
          <Button
            variant="outline"
            onClick={() => void send(sentTo)}
            loading={submitting}
            disabled={counting}
            className="w-full"
          >
            {counting ? `אפשר לבקש שוב בעוד ${remaining} שניות` : 'שליחת קישור חדש'}
          </Button>
          <div className="flex justify-center">
            <TextButton
              aria-disabled={submitting || undefined}
              onClick={() => {
                setReturned(true);
                setSentTo(undefined);
              }}
            >
              הכתובת שגויה? חזרה לטופס
            </TextButton>
          </div>
          {backToLogin}
        </>
      )}
    </SignInPage>
  );
};
