import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { EmailInput } from '../../components/form/EmailInput.js';
import { Input } from '../../components/ui/Input.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { TwoFactorCodeInput } from '../../components/form/TwoFactorCodeInput.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';
import { validateExistingPassword } from '../../lib/validation/password.js';
import { validateNewEmail } from '../../lib/validation/email.js';

type Field = 'newEmail' | 'currentPassword' | 'twoFactorCode';
type Errors = Partial<Record<Field, string | undefined>>;

export interface EmailRowProps {
  /** False for an account that signs in with Google only: it adds a password before it can change the address. */
  readonly hasPassword: boolean;
  /** The address a change is already waiting on (its link is out), from the account summary. */
  readonly pendingEmail: string | null;
}

/**
 * The account's address and the way to change it. Changing it is two steps, and the address does not
 * move in the first: the form emails a link to the NEW address, and the account changes when that link
 * is opened (`ConfirmEmailChangePage`). So after sending, this row says what is waiting - it never
 * shows the new address as the account's.
 */
export const EmailRow = ({ hasPassword, pendingEmail }: EmailRowProps) => {
  const { user, requestEmailChange } = useAuth();
  const announce = useAnnounce();
  const valueId = useId();

  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(pendingEmail);
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  // Closing the form removes the control that has focus: put it back on the button that opened it.
  const trigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) trigger.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (user === null) return null;

  const open = () => {
    setNewEmail('');
    setCurrentPassword('');
    setTwoFactorCode('');
    setBackup(false);
    setErrors({});
    setFormError(undefined);
    setEditing(true);
  };

  /** Closing takes the password and the code out of the page's memory, whether the request went or not. */
  const close = () => {
    setCurrentPassword('');
    setTwoFactorCode('');
    setEditing(false);
  };

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setTwoFactorCode('');
    setErrors((current) => ({ ...current, twoFactorCode: undefined }));
  };

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'newEmail') setNewEmail(value);
    else if (field === 'currentPassword') setCurrentPassword(value);
    else setTwoFactorCode(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'INCORRECT_PASSWORD') {
      setErrors({ currentPassword: 'הסיסמה הנוכחית שגויה' });
      focusFirstInvalid();
      return;
    }
    if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') {
      setErrors({ newEmail: describeError(error) });
      focusFirstInvalid();
      return;
    }
    if (error instanceof ApiError && error.code === 'EMAIL_NOT_SENT' && user.twoFactorEnabled) {
      // The code was accepted and is spent: the next try needs the next one.
      setTwoFactorCode('');
      setFormError(`${describeError(error)}, עם הקוד הבא מהאפליקציה`);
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
    if (invalidFieldsOf(error).has('newEmail')) {
      setErrors({ newEmail: 'כתובת האימייל אינה תקינה, או שהיא זהה לכתובת הנוכחית' });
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
      newEmail: validateNewEmail(newEmail, user.email),
      currentPassword: validateExistingPassword(currentPassword),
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
      const sentTo = await (user.twoFactorEnabled
        ? requestEmailChange(
            newEmail.trim(),
            currentPassword,
            normalizeTwoFactorCode(twoFactorCode),
          )
        : requestEmailChange(newEmail.trim(), currentPassword));
      setPending(sentTo);
      close();
      announce(`נשלח קישור אישור אל ${sentTo}`);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape' || submitting) return;
    event.preventDefault();
    close();
  };

  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-ink-muted">אימייל</dt>
      <dd className="flex flex-col gap-3">
        {editing ? (
          <form
            ref={formRef}
            aria-label="החלפת כתובת אימייל"
            noValidate
            onSubmit={submit}
            onKeyDown={onKeyDown}
            className="flex flex-col gap-4"
          >
            {formError !== undefined && <Alert tone="error">{formError}</Alert>}
            {/* So a password manager knows which saved entry the password below belongs to, and does not
                take the new address for the account's username. Invisible and out of the tab order. */}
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
            <EmailInput
              label="כתובת חדשה"
              name="newEmail"
              // Not "email": the browser would offer the address the account has now.
              autoComplete="off"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              dir="ltr"
              value={newEmail}
              onChange={update('newEmail')}
              onAcceptSuggestion={(address) => {
                setNewEmail(address);
                setErrors((current) => ({ ...current, newEmail: undefined }));
              }}
              error={errors.newEmail}
              readOnly={submitting}
              autoFocus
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
              נשלח קישור אישור לכתובת החדשה. הכתובת תתחלף רק אחרי שתפתחו אותו, ואז כל המכשירים
              האחרים יתנתקו. לכתובת הנוכחית יישלח אז קישור בתוקף ל־7 ימים שמחזיר אותה לחשבון, למקרה
              שההחלפה לא הייתה שלכם. אם אין לכם שליטה בתיבה הנוכחית, קחו את זה בחשבון - ושקלו להפעיל
              קודם אימות דו-שלבי, שמבקש קוד גם בקישור הזה.
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="submit"
                variant="secondary"
                loading={submitting}
                className="h-9 px-4 text-sm"
              >
                שליחת קישור אישור
              </Button>
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={close}
                className="h-9 px-4 text-sm"
              >
                ביטול
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span id={valueId} dir="ltr" className="min-w-0 break-words">
                {user.email}
              </span>
              {hasPassword && (
                <TextButton ref={trigger} aria-describedby={valueId} onClick={open}>
                  החלפת כתובת
                </TextButton>
              )}
            </div>
            {!hasPassword && (
              <p className="text-sm text-ink-muted">
                החשבון הזה נכנס עם Google ואין לו סיסמה. כדי להחליף את הכתובת צריך קודם להוסיף
                סיסמה, בכרטיס &quot;סיסמה&quot; למטה.
              </p>
            )}
            {pending !== null && (
              <Alert tone="info" silent>
                שלחנו קישור אישור אל <bdi className="font-medium">{pending}</bdi>. הכתובת של החשבון
                תתחלף רק אחרי שתפתחו אותו, מהדפדפן הזה, בתוך שעה. עד אז ממשיכים להתחבר עם הכתובת
                הנוכחית. שינוי סיסמה או ניתוק מכשירים מבטלים את הקישור.
              </Alert>
            )}
          </>
        )}
      </dd>
    </div>
  );
};
