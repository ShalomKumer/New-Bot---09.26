import { EmailInput } from '../../dna/form/EmailInput.js';
import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { ACTION, ACTIONS, FIELD_WIDTH, NOTE } from './accountStyles.js';
import { useEmailRow, type EmailRowProps } from './useEmailRow.js';

/**
 * The account's address and the way to change it. Changing it is two steps, and the address does not
 * move in the first: the form emails a link to the NEW address, and the account changes when that link
 * is opened (`ConfirmEmailChangePage`). So after sending, this row says what is waiting - it never
 * shows the new address as the account's.
 */
export const EmailRow = (props: EmailRowProps) => {
  const state = useEmailRow(props);
  if (state === null) return null;
  const {
    hasPassword,
    user,
    valueId,
    editing,
    pending,
    newEmail,
    setNewEmail,
    currentPassword,
    twoFactorCode,
    backup,
    errors,
    setErrors,
    formError,
    submitting,
    formRef,
    trigger,
    open,
    close,
    changeBackup,
    update,
    submit,
    onKeyDown,
  } = state;

  return (
    <div className="flex flex-col gap-1">
      <dt className="text-small text-muted">אימייל</dt>
      <dd className="flex flex-col gap-3">
        {editing ? (
          <form
            ref={formRef}
            aria-label="החלפת כתובת אימייל"
            noValidate
            onSubmit={submit}
            onKeyDown={onKeyDown}
            className="flex flex-col gap-5"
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
            <div className={`flex flex-col gap-5 ${FIELD_WIDTH}`}>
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
            </div>
            <p className={NOTE}>
              נשלח קישור אישור לכתובת החדשה. הכתובת תתחלף רק אחרי שתפתחו אותו, ואז כל המכשירים
              האחרים יתנתקו. לכתובת הנוכחית יישלח אז קישור בתוקף ל־7 ימים שמחזיר אותה לחשבון, למקרה
              שההחלפה לא הייתה שלכם. אם אין לכם שליטה בתיבה הנוכחית, קחו את זה בחשבון - ושקלו להפעיל
              קודם אימות דו-שלבי, שמבקש קוד גם בקישור הזה.
            </p>
            <div className={ACTIONS}>
              <Button type="submit" variant="outline" loading={submitting} className={ACTION}>
                שליחת קישור אישור
              </Button>
              <Button variant="outline" disabled={submitting} onClick={close} className={ACTION}>
                ביטול
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span id={valueId} dir="ltr" className="min-w-0 break-words text-body">
                {user.email}
              </span>
              {hasPassword && (
                <TextButton ref={trigger} aria-describedby={valueId} onClick={open}>
                  החלפת כתובת
                </TextButton>
              )}
            </div>
            {!hasPassword && (
              <p className={NOTE}>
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
