import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';
import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { TrashIcon } from '../../dna/icons/icons.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';
import { SettingsCard } from '../../dna/ui/surfaces/SettingsCard.js';
import { ACTION, FIELD_WIDTH } from './accountStyles.js';

/**
 * Deleting the account. The button only asks: a link goes to the account's own address, and the
 * account is deleted when that link is opened and confirmed (`DeleteAccountPage`). With two-factor on,
 * the code is asked here, where the request is made. An admin is told it cannot be done from here.
 */
export const DeleteAccountSection = () => {
  const { user, requestAccountDeletion } = useAuth();
  const announce = useAnnounce();

  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [codeError, setCodeError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  if (user === null) return null;

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setTwoFactorCode('');
    setCodeError(undefined);
  };

  const showFailure = (error: unknown) => {
    if (
      error instanceof ApiError &&
      (error.code === 'INVALID_TWO_FACTOR_CODE' || error.code === 'TWO_FACTOR_CODE_REQUIRED')
    ) {
      setCodeError(describeError(error));
      focusFirstInvalid();
      return;
    }
    if (error instanceof ApiError && error.code === 'EMAIL_NOT_SENT' && user.twoFactorEnabled) {
      // The code was accepted and is spent: the next try needs the next one.
      setTwoFactorCode('');
      setFormError(`${describeError(error)}, עם הקוד הבא מהאפליקציה`);
      return;
    }
    // Anything else may have come after the code was accepted (a server error, a lost answer): it is
    // spent, and typing it again would only say so. A cooldown, or a refusal that comes before the code is
    // looked at, spent nothing.
    const spentNothing =
      error instanceof ApiError &&
      [
        'DELETE_ACCOUNT_COOLDOWN',
        'ADMIN_ACCOUNT_NOT_DELETABLE',
        'EMAIL_CHANGE_UNDO_PENDING',
      ].includes(error.code);
    if (user.twoFactorEnabled && !spentNothing) setTwoFactorCode('');
    setFormError(describeError(error));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    if (user.twoFactorEnabled) {
      const problem = validateSecondFactor(twoFactorCode, backup);
      if (problem !== undefined) {
        setCodeError(problem);
        focusFirstInvalid();
        return;
      }
    }

    setSubmitting(true);
    try {
      const address = await (user.twoFactorEnabled
        ? requestAccountDeletion(normalizeTwoFactorCode(twoFactorCode))
        : requestAccountDeletion());
      setSentTo(address);
      setTwoFactorCode('');
      announce(`נשלח קישור לאישור מחיקת החשבון אל ${address}`);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SettingsCard title="מחיקת החשבון" icon={<TrashIcon className="text-brand" />}>
      <p className="text-body text-muted">
        אפשר למחוק את החשבון לצמיתות: הבוטים שלכם, מפתחות ה-API ששמרנו עבורם והמידע האישי נמחקים,
        ואי אפשר לשחזר אותם. יומן האבטחה וראיות ההסכמה נשמרים, כפי שכתוב במדיניות הפרטיות.
      </p>
      {/* What touches money is in the serious zone's mark (rule 3 of docs/design/account.md): a warning icon and a thicker edge. */}
      <SeriousNote>
        <p>
          האתר לא סוגר פוזיציות פתוחות ולא מבטל מפתחות בבורסה. כדאי לסגור אותן שם ולמחוק את המפתח
          בבורסה עצמה.
        </p>
      </SeriousNote>

      {user.role === 'admin' ? (
        <Alert tone="info">
          חשבון מנהל אי אפשר למחוק מכאן. יש לבקש מהמפעיל להסיר קודם את ההרשאה.
        </Alert>
      ) : (
        <>
          {sentTo !== null && (
            <Alert tone="info" silent>
              שלחנו קישור אל <bdi className="font-semibold">{sentTo}</bdi>. פתחו אותו מהדפדפן הזה,
              כשאתם מחוברים לחשבון, בתוך שעה, ואשרו שם את המחיקה. החשבון לא נמחק עד אז.
            </Alert>
          )}

          <form
            ref={formRef}
            aria-label="בקשת מחיקת החשבון"
            noValidate
            onSubmit={submit}
            className="flex flex-col gap-4"
          >
            {formError !== undefined && <Alert tone="error">{formError}</Alert>}
            {user.twoFactorEnabled && (
              <div className={FIELD_WIDTH}>
                <TwoFactorCodeInput
                  value={twoFactorCode}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    setTwoFactorCode(event.target.value);
                    setCodeError(undefined);
                  }}
                  error={codeError}
                  hint="הקוד שמוצג עכשיו באפליקציית האימות"
                  readOnly={submitting}
                  backup={backup}
                  onBackupChange={changeBackup}
                />
              </div>
            )}
            {/* It only sends a link to the account's own address, so it is an outline, not red (docs/design/account.md, round 1). */}
            <Button
              type="submit"
              variant="outline"
              loading={submitting}
              className={`${ACTION} self-start`}
            >
              {sentTo === null ? 'שליחת קישור למחיקת החשבון' : 'שליחה מחדש'}
            </Button>
          </form>
        </>
      )}
    </SettingsCard>
  );
};
