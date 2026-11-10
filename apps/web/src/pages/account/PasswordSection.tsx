import { useRef } from 'react';
import type { MouseEvent } from 'react';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { TwoFactorCodeInput } from '../../components/form/TwoFactorCodeInput.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { sectionClassName } from './sectionStyle.js';
import {
  usePasswordSection,
  DONE_MESSAGE,
  type PasswordSectionProps,
} from './usePasswordSection.js';

/**
 * The card for the password: a form to change it, or - for an account that signs in with Google
 * only - the way to add one.
 */
export const PasswordSection = (props: PasswordSectionProps) => {
  const state = usePasswordSection(props);
  // The trip through Google has been started: a second click would only start it again.
  const starting = useRef(false);
  if (state === null) return null;
  const {
    hasPassword,
    user,
    account,
    googleAddPasswordUrl,
    headingId,
    currentPassword,
    newPassword,
    confirmation,
    twoFactorCode,
    backup,
    errors,
    formError,
    done,
    submitting,
    startError,
    setStartError,
    formRef,
    changeBackup,
    update,
    handleSubmit,
  } = state;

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
