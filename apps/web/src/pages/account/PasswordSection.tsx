import { useRef } from 'react';
import type { MouseEvent } from 'react';
import { describeError } from '../../api/messages.js';
import { LockIcon } from '../../dna/icons/icons.js';
import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { SettingsCard } from '../../dna/ui/surfaces/SettingsCard.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { ACTION, FIELD_WIDTH, NOTE } from './accountStyles.js';
import {
  usePasswordSection,
  DONE_MESSAGE,
  type PasswordSectionProps,
} from './usePasswordSection.js';

/**
 * The card for the password: a form to change it, or - for an account that signs in with Google only - the way to add one. Its heading
 * is "סיסמה" in both states (the user left that to my judgment, 2026-10-27), and the button of the form says what it does.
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
      <SettingsCard title="סיסמה" icon={<LockIcon className="text-brand" />}>
        <p className="text-body text-muted">
          החשבון הזה נכנס עם Google, ולכן אין לו סיסמה לשנות. אפשר להוסיף סיסמה כדי להתחבר גם בלי
          Google. ההוספה מבקשת לאמת שוב מול Google.
        </p>
        {startError !== undefined && <Alert tone="error">{startError}</Alert>}
        <a
          href={googleAddPasswordUrl}
          onClick={begin}
          className={buttonClassName('outline', `${ACTION} self-start`)}
        >
          הוספת סיסמה
        </a>
      </SettingsCard>
    );
  }

  return (
    <SettingsCard title="סיסמה" icon={<LockIcon className="text-brand" />}>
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
        <div className={`flex flex-col gap-5 ${FIELD_WIDTH}`}>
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
        </div>

        <p className={NOTE}>
          אחרי השינוי כל המכשירים האחרים שמחוברים לחשבון יתנתקו, ונשלח אליכם אימייל על כך.
        </p>

        <Button
          type="submit"
          variant="outline"
          loading={submitting}
          className={`${ACTION} self-start`}
        >
          שינוי סיסמה
        </Button>
      </form>
    </SettingsCard>
  );
};
