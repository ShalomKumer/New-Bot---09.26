import { useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, MouseEvent } from 'react';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { TwoFactorCodeInput } from '../../components/form/TwoFactorCodeInput.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';
import {
  PASSWORD_MIN_LENGTH,
  validateChangedPassword,
  validateExistingPassword,
  validatePasswordConfirmation,
} from '../../lib/validation/password.js';
import { sectionClassName } from './sectionStyle.js';

type Field = 'currentPassword' | 'newPassword' | 'confirmation' | 'twoFactorCode';
type Errors = Partial<Record<Field, string | undefined>>;

const DONE_MESSAGE = 'הסיסמה שונתה. כל המכשירים האחרים נותקו, והדפדפן הזה נשאר מחובר';

export interface PasswordSectionProps {
  /** False for an account that signs in with Google only: there is no password to change. */
  readonly hasPassword: boolean;
}

export const PasswordSection = ({ hasPassword }: PasswordSectionProps) => {
  const { user, account, changePassword, googleAddPasswordUrl } = useAuth();
  const announce = useAnnounce();
  const headingId = useId();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [startError, setStartError] = useState<string | undefined>(undefined);
  // The trip through Google has been started: a second click would only start it again.
  const starting = useRef(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  if (user === null) return null;

  if (!hasPassword) {
    // The way in is a full-page trip through Google. The access cookie may have run out while this
    // page was open (the API call below renews it), and a navigation cannot renew it by itself.
    const begin = async (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      if (starting.current) return;
      starting.current = true;
      setStartError(undefined);
      try {
        await account();
      } catch (error) {
        starting.current = false;
        setStartError(describeError(error));
        return;
      }
      window.location.assign(googleAddPasswordUrl);
    };

    return (
      <section aria-labelledby={headingId} className={sectionClassName}>
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          סיסמה
        </h2>
        <p className="text-ink-muted">
          החשבון הזה נכנס עם Google, ולכן אין לו סיסמה לשנות. אפשר להוסיף סיסמה כדי להתחבר גם בלי
          Google. ההוספה מבקשת לאמת שוב מול Google.
        </p>
        {startError !== undefined && <Alert tone="error">{startError}</Alert>}
        <a
          href={googleAddPasswordUrl}
          onClick={begin}
          className={buttonClassName('secondary', 'w-full')}
        >
          הוספת סיסמה
        </a>
      </section>
    );
  }

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setTwoFactorCode('');
    setErrors((current) => ({ ...current, twoFactorCode: undefined }));
  };

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'currentPassword') setCurrentPassword(value);
    else if (field === 'newPassword') setNewPassword(value);
    else if (field === 'twoFactorCode') setTwoFactorCode(value);
    else setConfirmation(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
    setDone(false);
  };

  const showFailure = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'INCORRECT_PASSWORD') {
      setErrors({ currentPassword: 'הסיסמה הנוכחית שגויה' });
      focusFirstInvalid();
      return;
    }
    if (
      error instanceof ApiError &&
      (error.code === 'INVALID_TWO_FACTOR_CODE' || error.code === 'TWO_FACTOR_CODE_REQUIRED')
    ) {
      setErrors({ twoFactorCode: describeError(error) });
      focusFirstInvalid();
      return;
    }
    const fields = invalidFieldsOf(error);
    if (fields.has('currentPassword') || fields.has('newPassword')) {
      setErrors({
        // The one rule the page cannot always check by itself is the address inside the password.
        currentPassword: fields.has('currentPassword') ? 'הסיסמה הנוכחית אינה תקינה' : undefined,
        newPassword: fields.has('newPassword')
          ? 'הסיסמה החדשה אינה עומדת בדרישות. אסור שתכיל את כתובת האימייל של החשבון'
          : undefined,
      });
      focusFirstInvalid();
      return;
    }
    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);
    setDone(false);

    const next: Errors = {
      currentPassword: validateExistingPassword(currentPassword),
      newPassword: validateChangedPassword(currentPassword, newPassword, user.email),
      confirmation: validatePasswordConfirmation(newPassword, confirmation),
      ...(user.twoFactorEnabled
        ? { twoFactorCode: validateSecondFactor(twoFactorCode, backup) }
        : {}),
    };
    if (Object.values(next).some((message) => message !== undefined)) {
      setErrors(next);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      if (user.twoFactorEnabled) {
        await changePassword(currentPassword, newPassword, normalizeTwoFactorCode(twoFactorCode));
      } else {
        await changePassword(currentPassword, newPassword);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      setTwoFactorCode('');
      setErrors({});
      setDone(true);
      announce(DONE_MESSAGE);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-labelledby={headingId} className={sectionClassName}>
      <h2 id={headingId} className="text-lg font-semibold tracking-tight">
        שינוי סיסמה
      </h2>

      {formError !== undefined && <Alert tone="error">{formError}</Alert>}
      {done && (
        <Alert tone="success" silent>
          {DONE_MESSAGE}.
        </Alert>
      )}

      <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* So a password manager can offer to update the saved entry of THIS account. Invisible and
            out of the tab order: the address is not something to edit here. */}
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
          label="סיסמה נוכחית"
          type="password"
          name="currentPassword"
          autoComplete="current-password"
          value={currentPassword}
          onChange={update('currentPassword')}
          error={errors.currentPassword}
          readOnly={submitting}
        />
        <Input
          label="סיסמה חדשה"
          type="password"
          name="newPassword"
          autoComplete="new-password"
          hint={`לפחות ${PASSWORD_MIN_LENGTH} תווים`}
          value={newPassword}
          onChange={update('newPassword')}
          error={errors.newPassword}
          readOnly={submitting}
        />
        <Input
          label="אימות סיסמה חדשה"
          type="password"
          name="confirmation"
          autoComplete="new-password"
          value={confirmation}
          onChange={update('confirmation')}
          error={errors.confirmation}
          readOnly={submitting}
        />
        {user.twoFactorEnabled && (
          <TwoFactorCodeInput
            value={twoFactorCode}
            onChange={update('twoFactorCode')}
            error={errors.twoFactorCode}
            hint="הקוד שמוצג עכשיו באפליקציית האימות"
            readOnly={submitting}
            backup={backup}
            onBackupChange={changeBackup}
          />
        )}

        <p className="text-sm text-ink-muted">
          אחרי השינוי כל המכשירים האחרים שמחוברים לחשבון יתנתקו, ונשלח אליכם אימייל על כך.
        </p>

        <Button type="submit" loading={submitting} className="w-full">
          שינוי סיסמה
        </Button>
      </form>
    </section>
  );
};
