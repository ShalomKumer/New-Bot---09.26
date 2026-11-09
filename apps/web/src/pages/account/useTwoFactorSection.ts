import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import { ApiError } from '../../api/authClient.js';
import type { TwoFactorSetup } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import {
  normalizeTwoFactorCode,
  validateSecondFactor,
  validateTwoFactorCode,
} from '../../lib/validation/secondFactor.js';
import { validateExistingPassword } from '../../lib/validation/password.js';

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
export interface TwoFactorSectionProps {
  /** False for an account that signs in with Google only: turning it on asks for the password. */
  readonly hasPassword: boolean;
  /** Unused backup codes as the account page loaded them; `null` while two-factor is off. */
  readonly backupCodesLeft: number | null;
}

/**
 * The state and the steps of the two-factor card: turning it on, asking for a new set of backup
 * codes and turning it off, each after the password and a code. Null when nobody is signed in.
 */
export const useTwoFactorSection = ({ hasPassword, backupCodesLeft }: TwoFactorSectionProps) => {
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

  return {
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
  };
};
