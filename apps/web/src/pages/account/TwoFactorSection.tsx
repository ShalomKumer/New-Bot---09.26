import { QRCodeSVG } from 'qrcode.react';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { CopyButton } from '../../components/ui/CopyButton.js';
import { Input } from '../../components/ui/Input.js';
import { TwoFactorCodeInput } from '../../components/form/TwoFactorCodeInput.js';
import { BackupCodesPanel } from './BackupCodesPanel.js';
import { sectionClassName } from './sectionStyle.js';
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
    headingId,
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

  const buttons = (label: string, variant: 'primary' | 'secondary' = 'primary') => (
    <div className="flex flex-col gap-3">
      <Button type="submit" variant={variant} loading={submitting} className="w-full">
        {label}
      </Button>
      <Button variant="secondary" disabled={submitting} onClick={reset} className="w-full">
        ביטול
      </Button>
    </div>
  );

  return (
    <section aria-labelledby={headingId} className={sectionClassName}>
      <h2 id={headingId} className="text-lg font-semibold tracking-tight">
        אימות דו-שלבי
      </h2>

      {notice !== undefined && (stage === 'idle' || stage === 'codes') && (
        <Alert tone="success" silent>
          {notice}.
        </Alert>
      )}
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      {stage === 'idle' && !isOn && (
        <>
          <p className="text-ink-muted">
            אימות דו-שלבי מוסיף לסיסמה קוד בן 6 ספרות שמתחלף כל חצי דקה באפליקציה בטלפון. בהפעלה
            תקבלו עשרה קודי גיבוי למקרה שהטלפון יאבד.
            {user.role === 'admin' && ' כמנהלים, אי אפשר להשתמש בפעולות ניהול בלעדיו.'}
          </p>
          {hasPassword ? (
            <Button
              ref={trigger}
              variant="secondary"
              onClick={() => begin('password')}
              className="w-full"
            >
              הפעלת אימות דו-שלבי
            </Button>
          ) : (
            <p className="text-ink-muted">
              ההפעלה דורשת סיסמה, והחשבון הזה נכנס עם Google בלבד. הוסיפו קודם סיסמה בכרטיס
              &quot;סיסמה&quot;, ואז אפשר להפעיל.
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
          <p className="text-ink-muted">
            האימות הדו-שלבי <strong className="font-semibold text-ink">פעיל</strong>. כל התחברות,
            שינוי סיסמה ואיפוס סיסמה דורשים קוד מהאפליקציה.
          </p>
          <p className="text-ink-muted" data-testid="backup-codes-left">
            {left === null || left === 0
              ? 'לא נשארו קודי גיבוי. כדאי ליצור סט חדש.'
              : `נשארו ${left} קודי גיבוי.`}
          </p>
          <div className="flex flex-col gap-3">
            <Button
              ref={renewTrigger}
              variant="secondary"
              onClick={() => begin('renew')}
              className="w-full"
            >
              יצירת סט קודי גיבוי חדש
            </Button>
            <Button
              ref={disableTrigger}
              variant="secondary"
              onClick={() => begin('disable')}
              className="w-full"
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
          <p className="text-ink-muted">כדי להתחיל, אשרו שוב את הסיסמה של החשבון.</p>
          {passwordField}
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
            className="flex list-decimal flex-col gap-2 ps-5 text-ink-muted outline-none"
          >
            <li>התקינו בטלפון אפליקציית אימות, למשל Google Authenticator או Authy.</li>
            <li>סרקו את הקוד שלמטה, או הזינו את המפתח ידנית.</li>
            <li>הקלידו כאן את הקוד בן 6 הספרות שהאפליקציה מציגה.</li>
          </ol>

          <div className="flex justify-center">
            <QRCodeSVG
              value={setup.otpauthUrl}
              size={176}
              level="M"
              marginSize={4}
              // Black on white in BOTH themes, on purpose: a scanner needs that contrast, not the page's tokens.
              bgColor="#FFFFFF"
              fgColor="#000000"
              title="קוד QR להוספת החשבון לאפליקציית האימות"
              className="rounded-lg border border-line"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <p id={keyLabelId} className="text-sm font-medium">
              מפתח להזנה ידנית
            </p>
            {/* `code` has no name of its own (ARIA forbids naming it): the label belongs to the group. */}
            <div
              role="group"
              aria-labelledby={keyLabelId}
              className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3"
            >
              <code dir="ltr" className="min-w-0 font-mono text-sm">
                {grouped(setup.secret)}
              </code>
              <CopyButton value={setup.secret} />
            </div>
            <a
              href={setup.otpauthUrl}
              className="-ms-3 inline-flex h-9 items-center self-start rounded-full px-3 text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent"
            >
              פתיחה באפליקציה במכשיר הזה
            </a>
          </div>

          <TwoFactorCodeInput
            value={code}
            onChange={changeCode}
            error={errors.code}
            readOnly={submitting}
          />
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
          {passwordField}
          <TwoFactorCodeInput
            value={code}
            onChange={changeCode}
            error={errors.code}
            readOnly={submitting}
            backup={backup}
            onBackupChange={changeBackup}
          />
          {buttons('כיבוי', 'secondary')}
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
          {passwordField}
          <TwoFactorCodeInput
            value={code}
            onChange={changeCode}
            error={errors.code}
            readOnly={submitting}
            backup={backup}
            onBackupChange={changeBackup}
          />
          {buttons('יצירת סט חדש')}
        </form>
      )}
    </section>
  );
};
