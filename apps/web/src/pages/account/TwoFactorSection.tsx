import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ApiError } from '../../api/authClient.js';
import type { TwoFactorSetup } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { CopyButton } from '../../components/ui/CopyButton.js';
import { Input } from '../../components/ui/Input.js';
import { TwoFactorCodeInput } from '../../components/form/TwoFactorCodeInput.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import {
  normalizeTwoFactorCode,
  validateSecondFactor,
  validateTwoFactorCode,
} from '../../lib/validation/secondFactor.js';
import { validateExistingPassword } from '../../lib/validation/password.js';
import { BackupCodesPanel } from './BackupCodesPanel.js';
import { sectionClassName } from './sectionStyle.js';

/**
 * idle: the state of the account and the button that starts a change.
 * password / scan: turning it on - the password first, then the secret and the first code.
 * codes: the ten backup codes, shown once, after turning it on or asking for a new set.
 * disable / renew: turning it off, or replacing the backup codes - the password and a code.
 */
type Stage = 'idle' | 'password' | 'scan' | 'codes' | 'disable' | 'renew';
type Field = 'password' | 'code';
type Errors = Partial<Record<Field, string | undefined>>;

const ON_MESSAGE = 'האימות הדו-שלבי הופעל. כל ההתחברויות האחרות נותקו, והדפדפן הזה נשאר מחובר';
const RENEWED_MESSAGE = 'נוצר סט חדש של קודי גיבוי. הקודים הישנים כבר לא תקפים';
const OFF_MESSAGE =
  'האימות הדו-שלבי כובה. כל ההתחברויות האחרות נותקו, ופעולות הניהול חסומות עד שתפעילו אותו מחדש';

/** "ABCD EFGH ..." - easier to type from than thirty-two letters in a row. */
const grouped = (secret: string): string => secret.match(/.{1,4}/g)?.join(' ') ?? secret;

export interface TwoFactorSectionProps {
  /** False for an account that signs in with Google only: turning it on asks for the password. */
  readonly hasPassword: boolean;
  /** Unused backup codes as the account page loaded them; `null` while two-factor is off. */
  readonly backupCodesLeft: number | null;
}

/**
 * Two-factor authentication, for everyone (mandatory for admins). Turning it on hands the secret to
 * the page once (to draw the QR code and the typed key) and keeps it in this component's memory
 * only: it is gone as soon as the setup ends or is cancelled. The backup codes follow the same rule:
 * they live in this component's memory until the person says they saved them.
 */
export const TwoFactorSection = ({ hasPassword, backupCodesLeft }: TwoFactorSectionProps) => {
  const { user, startTwoFactorSetup, enableTwoFactor, disableTwoFactor, regenerateBackupCodes } =
    useAuth();
  const announce = useAnnounce();
  const headingId = useId();
  const keyLabelId = useId();

  const [stage, setStage] = useState<Stage>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [backup, setBackup] = useState(false);
  const [codes, setCodes] = useState<readonly string[]>([]);
  // The count the page loaded, until this card changes it (a new set, or the first one).
  const [left, setLeft] = useState(backupCodesLeft);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  // Leaving a form removes the control that has focus: put it on the button that opens the next
  // thing, instead of letting it fall to the top of the page.
  const trigger = useRef<HTMLButtonElement>(null);
  const renewTrigger = useRef<HTMLButtonElement>(null);
  const disableTrigger = useRef<HTMLButtonElement>(null);
  const lastOpened = useRef<'renew' | 'disable'>('renew');
  // The password form is replaced by the steps: focus goes to them, not to the top of the page.
  const steps = useRef<HTMLOListElement>(null);
  const previous = useRef<Stage>('idle');
  const isOnNow = user?.twoFactorEnabled === true;
  useEffect(() => {
    if (previous.current !== 'idle' && stage === 'idle') {
      // Back on the card: the button that opened what just closed, or the one that is left of it.
      (isOnNow
        ? lastOpened.current === 'disable'
          ? disableTrigger
          : renewTrigger
        : trigger
      ).current?.focus();
    }
    if (stage === 'scan') steps.current?.focus();
    previous.current = stage;
  }, [stage, isOnNow]);

  // The codes are shown once and live in this component's memory: closing or reloading the tab while
  // they are on screen would lose them for good, so the browser asks first. (Not for in-app navigation.)
  const showingCodes = stage === 'codes';
  useEffect(() => {
    if (!showingCodes) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [showingCodes]);

  if (user === null) return null;
  const isOn = user.twoFactorEnabled;

  const reset = () => {
    setStage('idle');
    setPassword('');
    setCode('');
    setSetup(null);
    setBackup(false);
    setCodes([]);
    setErrors({});
    setFormError(undefined);
  };

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setCode('');
    setErrors((current) => ({ ...current, code: undefined }));
  };

  const begin = (next: 'password' | 'disable' | 'renew') => {
    if (next !== 'password') lastOpened.current = next;
    reset();
    setNotice(undefined);
    setStage(next);
  };

  const cancelOnEscape = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape' || submitting) return;
    event.preventDefault();
    reset();
  };

  const changePassword = (event: ChangeEvent<HTMLInputElement>) => {
    setPassword(event.target.value);
    setErrors((current) => ({ ...current, password: undefined }));
  };
  const changeCode = (event: ChangeEvent<HTMLInputElement>) => {
    setCode(event.target.value);
    setErrors((current) => ({ ...current, code: undefined }));
  };

  const showFailure = (failure: unknown) => {
    if (failure instanceof ApiError && failure.code === 'INCORRECT_PASSWORD') {
      setErrors({ password: 'הסיסמה הנוכחית שגויה' });
      focusFirstInvalid();
      return;
    }
    if (failure instanceof ApiError && failure.code === 'INVALID_TWO_FACTOR_CODE') {
      setErrors({ code: describeError(failure) });
      focusFirstInvalid();
      return;
    }
    if (failure instanceof ApiError && failure.code === 'TWO_FACTOR_SETUP_EXPIRED') {
      // The secret that was shown is gone: the person starts again from the password.
      setSetup(null);
      setCode('');
      setStage('password');
    }
    setFormError(describeError(failure));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const asksPassword = stage === 'password' || stage === 'disable' || stage === 'renew';
    const next: Errors = {
      ...(asksPassword ? { password: validateExistingPassword(password) } : {}),
      // The first code of a setup is the app's; where a backup code is accepted, the switch decides.
      ...(stage === 'scan' ? { code: validateTwoFactorCode(code) } : {}),
      ...(stage === 'disable' || stage === 'renew'
        ? { code: validateSecondFactor(code, backup) }
        : {}),
    };
    if (Object.values(next).some((message) => message !== undefined)) {
      setErrors(next);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      if (stage === 'password') {
        setSetup(await startTwoFactorSetup(password));
        setPassword('');
        setErrors({});
        setStage('scan');
      } else if (stage === 'scan') {
        const fresh = await enableTwoFactor(normalizeTwoFactorCode(code));
        lastOpened.current = 'renew';
        reset();
        setCodes(fresh);
        setLeft(fresh.length);
        setStage('codes');
        setNotice(ON_MESSAGE);
        announce(ON_MESSAGE);
      } else if (stage === 'renew') {
        const fresh = await regenerateBackupCodes(password, normalizeTwoFactorCode(code));
        lastOpened.current = 'renew';
        reset();
        setCodes(fresh);
        setLeft(fresh.length);
        setStage('codes');
        announce(RENEWED_MESSAGE);
      } else if (stage === 'disable') {
        await disableTwoFactor(password, normalizeTwoFactorCode(code));
        reset();
        setNotice(OFF_MESSAGE);
        announce(OFF_MESSAGE);
      }
    } catch (failure) {
      showFailure(failure);
    } finally {
      setSubmitting(false);
    }
  };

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
