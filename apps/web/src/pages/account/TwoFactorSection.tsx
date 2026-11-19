import { QrCode } from '../../dna/account/QrCode.js';
import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { ShieldIcon } from '../../dna/icons/icons.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { CopyButton } from '../../dna/ui/buttons/CopyButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { SettingsCard } from '../../dna/ui/surfaces/SettingsCard.js';
import { ACTION, ACTIONS, FIELD_WIDTH } from './accountStyles.js';
import { BackupCodesPanel } from './BackupCodesPanel.js';
import { useTwoFactorSection, type TwoFactorSectionProps } from './useTwoFactorSection.js';

/** "ABCD EFGH ..." - easier to type from than thirty-two letters in a row. */
const grouped = (secret: string): string => secret.match(/.{1,4}/g)?.join(' ') ?? secret;

/**
 * Two-factor authentication, for everyone (mandatory for admins). Turning it on hands the secret to
 * the page once (to draw the QR code and the typed key) and keeps it in this component's memory
 * only: it is gone as soon as the setup ends or is cancelled. The backup codes follow the same rule:
 * they live in this component's memory until the person says they saved them.
 */
export const TwoFactorSection = (props: TwoFactorSectionProps) => {
  const state = useTwoFactorSection(props);
  if (state === null) return null;
  const {
    hasPassword,
    user,
    keyLabelId,
    stage,
    password,
    code,
    setup,
    backup,
    codes,
    left,
    errors,
    formError,
    notice,
    submitting,
    formRef,
    trigger,
    renewTrigger,
    disableTrigger,
    steps,
    isOn,
    reset,
    changeBackup,
    begin,
    cancelOnEscape,
    changePassword,
    changeCode,
    submit,
  } = state;

  const passwordField = (
    <Input
      label="סיסמה נוכחית"
      type="password"
      name="currentPassword"
      autoComplete="current-password"
      value={password}
      onChange={changePassword}
      error={errors.password}
      readOnly={submitting}
      autoFocus
    />
  );

  // The orange is for a guided flow that is open (docs/design/account.md, round 3); turning the protection off is an outline, never red.
  const buttons = (label: string, variant: 'primary' | 'outline' = 'primary') => (
    <div className={ACTIONS}>
      <Button type="submit" variant={variant} loading={submitting} className={ACTION}>
        {label}
      </Button>
      <Button variant="outline" disabled={submitting} onClick={reset} className={ACTION}>
        ביטול
      </Button>
    </div>
  );

  return (
    <SettingsCard title="אימות דו-שלבי" icon={<ShieldIcon className="text-brand" />}>
      {notice !== undefined && (stage === 'idle' || stage === 'codes') && (
        <Alert tone="success" silent>
          {notice}.
        </Alert>
      )}
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      {stage === 'idle' && !isOn && (
        <>
          <p className="text-body text-muted">
            אימות דו-שלבי מוסיף לסיסמה קוד בן 6 ספרות שמתחלף כל חצי דקה באפליקציה בטלפון. בהפעלה
            תקבלו עשרה קודי גיבוי למקרה שהטלפון יאבד.
            {user.role === 'admin' && ' כמנהלים, אי אפשר להשתמש בפעולות ניהול בלעדיו.'}
          </p>
          {hasPassword ? (
            <Button
              ref={trigger}
              variant="outline"
              onClick={() => begin('password')}
              className={`${ACTION} self-start`}
            >
              הפעלת אימות דו-שלבי
            </Button>
          ) : (
            <p className="text-body text-muted">
              ההפעלה דורשת סיסמה, והחשבון הזה נכנס עם Google בלבד. הוסיפו קודם סיסמה בכרטיס
              &quot;סיסמה&quot; שבלשונית &quot;פרטים וסיסמה&quot;, ואז אפשר להפעיל.
              {user.role === 'admin' && ' עד אז פעולות הניהול יישארו חסומות.'}
            </p>
          )}
        </>
      )}

      {stage === 'codes' && (
        <BackupCodesPanel
          codes={codes}
          onDone={() => {
            reset();
          }}
        />
      )}

      {stage === 'idle' && isOn && (
        <>
          <p className="text-body text-muted">
            האימות הדו-שלבי <strong className="font-semibold text-ink">פעיל</strong>. כל התחברות,
            שינוי סיסמה ואיפוס סיסמה דורשים קוד מהאפליקציה.
          </p>
          <p className="text-body text-muted" data-testid="backup-codes-left">
            {left === null || left === 0
              ? 'לא נשארו קודי גיבוי. כדאי ליצור סט חדש.'
              : `נשארו ${left} קודי גיבוי.`}
          </p>
          <div className={ACTIONS}>
            <Button
              ref={renewTrigger}
              variant="outline"
              onClick={() => begin('renew')}
              className={ACTION}
            >
              יצירת סט קודי גיבוי חדש
            </Button>
            <Button
              ref={disableTrigger}
              variant="outline"
              onClick={() => begin('disable')}
              className={ACTION}
            >
              כיבוי האימות הדו-שלבי
            </Button>
          </div>
        </>
      )}

      {stage === 'password' && (
        <form
          ref={formRef}
          noValidate
          onSubmit={submit}
          onKeyDown={cancelOnEscape}
          className="flex flex-col gap-5"
        >
          <p className="text-body text-muted">כדי להתחיל, אשרו שוב את הסיסמה של החשבון.</p>
          <div className={FIELD_WIDTH}>{passwordField}</div>
          {buttons('המשך')}
        </form>
      )}

      {stage === 'scan' && setup !== null && (
        <form
          ref={formRef}
          noValidate
          onSubmit={submit}
          onKeyDown={cancelOnEscape}
          className="flex flex-col gap-5"
        >
          <ol
            role="list"
            ref={steps}
            tabIndex={-1}
            className="flex list-decimal flex-col gap-2 ps-5 text-body text-muted outline-none"
          >
            <li>התקינו בטלפון אפליקציית אימות, למשל Google Authenticator או Authy.</li>
            <li>סרקו את הקוד שלמטה, או הזינו את המפתח ידנית.</li>
            <li>הקלידו כאן את הקוד בן 6 הספרות שהאפליקציה מציגה.</li>
          </ol>

          <QrCode value={setup.otpauthUrl} title="קוד QR להוספת החשבון לאפליקציית האימות" />

          <div className="flex flex-col gap-1.5">
            <p id={keyLabelId} className="text-label font-semibold">
              מפתח להזנה ידנית
            </p>
            {/* `code` has no name of its own (ARIA forbids naming it): the label belongs to the group. */}
            <div
              role="group"
              aria-labelledby={keyLabelId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-alert border border-line px-4 py-3"
            >
              <code dir="ltr" className="min-w-0 font-mono text-label">
                {grouped(setup.secret)}
              </code>
              <CopyButton value={setup.secret} />
            </div>
            <a
              href={setup.otpauthUrl}
              className={textActionClassName('link', '-ms-2.5 self-start')}
            >
              פתיחה באפליקציה במכשיר הזה
            </a>
          </div>

          <div className={FIELD_WIDTH}>
            <TwoFactorCodeInput
              value={code}
              onChange={changeCode}
              error={errors.code}
              readOnly={submitting}
            />
          </div>
          {buttons('הפעלה')}
        </form>
      )}

      {stage === 'disable' && (
        <form
          ref={formRef}
          noValidate
          onSubmit={submit}
          onKeyDown={cancelOnEscape}
          className="flex flex-col gap-5"
        >
          <Alert tone="info">
            אחרי הכיבוי פעולות ניהול ייחסמו עד שתפעילו את האימות מחדש, וכל ההתחברויות האחרות ינותקו.
          </Alert>
          <div className={`flex flex-col gap-5 ${FIELD_WIDTH}`}>
            {passwordField}
            <TwoFactorCodeInput
              value={code}
              onChange={changeCode}
              error={errors.code}
              readOnly={submitting}
              backup={backup}
              onBackupChange={changeBackup}
            />
          </div>
          {buttons('כיבוי', 'outline')}
        </form>
      )}

      {stage === 'renew' && (
        <form
          ref={formRef}
          noValidate
          onSubmit={submit}
          onKeyDown={cancelOnEscape}
          className="flex flex-col gap-5"
        >
          <Alert tone="info">
            סט חדש מבטל את כל הקודים הישנים מיד. ההתחברויות הפתוחות לא ינותקו.
          </Alert>
          <div className={`flex flex-col gap-5 ${FIELD_WIDTH}`}>
            {passwordField}
            <TwoFactorCodeInput
              value={code}
              onChange={changeCode}
              error={errors.code}
              readOnly={submitting}
              backup={backup}
              onBackupChange={changeBackup}
            />
          </div>
          {buttons('יצירת סט חדש')}
        </form>
      )}
    </SettingsCard>
  );
};
