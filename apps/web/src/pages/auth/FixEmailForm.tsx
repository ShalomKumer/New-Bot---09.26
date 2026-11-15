import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { EmailInput } from '../../dna/form/EmailInput.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { validateExistingPassword } from '../../lib/validation/password.js';
import { validateNewEmail } from '../../lib/validation/email.js';

type Field = 'email' | 'currentPassword';
type Errors = Partial<Record<Field, string | undefined>>;

export interface FixEmailFormProps {
  /** The address the account has now (the mistyped one): the new one must differ from it. */
  readonly currentEmail: string;
  /** The address moved and a link went to it. The parent closes the form: what was typed goes with it. */
  readonly onFixed: (email: string) => void;
  readonly onCancel: () => void;
  /**
   * Told when the form has something wrong on it and how many times something went wrong, so the page can make Or sad and play the
   * sink again for each (docs/design/auth.md, rule 9).
   */
  readonly onProblem?: (problem: { readonly failed: boolean; readonly failures: number }) => void;
}

/**
 * "Wrong address?" on the verification page: the person who mistyped their email at registration
 * gives the right one and the current password, and a fresh link goes there. The address is not
 * proved by this - only by the link - so it stays unverified until that link is opened.
 */
export const FixEmailForm = ({ currentEmail, onFixed, onCancel, onProblem }: FixEmailFormProps) => {
  const { correctEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [failures, setFailures] = useState(0);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const failed =
    formError !== undefined || Object.values(errors).some((message) => message !== undefined);
  useEffect(() => {
    onProblem?.({ failed, failures });
  }, [failed, failures, onProblem]);

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'email') setEmail(value);
    else setCurrentPassword(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    setFailures((count) => count + 1);
    if (error instanceof ApiError && error.code === 'INCORRECT_PASSWORD') {
      setErrors({ currentPassword: 'הסיסמה הנוכחית שגויה' });
      focusFirstInvalid();
      return;
    }
    if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') {
      setErrors({ email: describeError(error) });
      focusFirstInvalid();
      return;
    }
    if (invalidFieldsOf(error).has('email')) {
      setErrors({ email: 'כתובת האימייל אינה תקינה, או שהיא זהה לכתובת הנוכחית' });
      focusFirstInvalid();
      return;
    }
    setFormError(describeError(error));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const next: Errors = {
      email: validateNewEmail(email, currentEmail),
      currentPassword: validateExistingPassword(currentPassword),
    };
    if (Object.values(next).some((message) => message !== undefined)) {
      setErrors(next);
      setFailures((count) => count + 1);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      const user = await correctEmail(email.trim(), currentPassword);
      onFixed(user.email);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape' || submitting) return;
    event.preventDefault();
    onCancel();
  };

  return (
    <form
      ref={formRef}
      aria-label="תיקון כתובת האימייל"
      noValidate
      onSubmit={submit}
      onKeyDown={onKeyDown}
      className="flex flex-col gap-(--sp-stack) border-t border-line pt-(--sp-stack)"
    >
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}
      {/* So a password manager knows which saved entry the password below belongs to, and does not
          take the corrected address for the account's username. Invisible and out of the tab order. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={currentEmail}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />
      <EmailInput
        label="הכתובת הנכונה"
        name="email"
        // Not "email": the browser would offer the address that is wrong.
        autoComplete="off"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        dir="ltr"
        value={email}
        onChange={update('email')}
        onAcceptSuggestion={(address) => {
          setEmail(address);
          setErrors((current) => ({ ...current, email: undefined }));
        }}
        error={errors.email}
        readOnly={submitting}
        autoFocus
      />
      <Input
        label="סיסמה"
        type="password"
        name="currentPassword"
        autoComplete="current-password"
        value={currentPassword}
        onChange={update('currentPassword')}
        error={errors.currentPassword}
        hint="הסיסמה שבחרתם בהרשמה"
        readOnly={submitting}
      />
      <p className="text-small text-muted">
        נשלח קישור אימות לכתובת הנכונה. עד שתפתחו אותו הכתובת נשארת לא מאומתת.
      </p>
      <div className="flex flex-col items-center gap-1">
        <Button type="submit" loading={submitting} className="w-full">
          עדכון הכתובת ושליחת קישור
        </Button>
        <TextButton aria-disabled={submitting || undefined} onClick={onCancel}>
          ביטול
        </TextButton>
      </div>
    </form>
  );
};
