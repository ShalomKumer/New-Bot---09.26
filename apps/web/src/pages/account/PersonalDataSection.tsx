import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';
import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { MailIcon } from '../../dna/icons/icons.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SettingsCard } from '../../dna/ui/surfaces/SettingsCard.js';
import { ACTION, FIELD_WIDTH } from './accountStyles.js';

/**
 * A copy of the data the site holds about the account. The button only asks: a link goes to the
 * account's own address, and the file is made when that link is opened (`DataExportPage`). With
 * two-factor on, the code is asked here, where the request is made.
 */
export const PersonalDataSection = () => {
  const { user, requestDataExport } = useAuth();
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
    // spent, and typing it again would only say so. A cooldown comes before the code is looked at.
    if (
      user.twoFactorEnabled &&
      !(error instanceof ApiError && error.code === 'DATA_EXPORT_COOLDOWN')
    ) {
      setTwoFactorCode('');
    }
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
        ? requestDataExport(normalizeTwoFactorCode(twoFactorCode))
        : requestDataExport());
      setSentTo(address);
      setTwoFactorCode('');
      announce(`נשלח קישור להורדת המידע אל ${address}`);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SettingsCard title="המידע שלי" icon={<MailIcon className="text-brand" />}>
      <p className="text-body text-muted">
        אפשר לקבל עותק של המידע האישי ששמור עליכם באתר: פרטי החשבון, הבוטים, ההסכמות, המכשירים ויומן
        האבטחה. הקובץ לא כולל סיסמאות, מפתחות API או סודות. נשלח קישור חד-פעמי, בתוקף לשעה, לכתובת
        האימייל של החשבון.
      </p>

      {sentTo !== null && (
        <Alert tone="info" silent>
          שלחנו קישור אל <bdi className="font-semibold">{sentTo}</bdi>. פתחו אותו מהדפדפן הזה, כשאתם
          מחוברים לחשבון, בתוך שעה. הקישור פועל פעם אחת.
        </Alert>
      )}

      <form
        ref={formRef}
        aria-label="בקשת עותק של המידע"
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
        <Button
          type="submit"
          variant="outline"
          loading={submitting}
          className={`${ACTION} self-start`}
        >
          {sentTo === null ? 'שליחת קישור להורדת המידע' : 'שליחה מחדש'}
        </Button>
      </form>
    </SettingsCard>
  );
};
