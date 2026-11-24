import { useId, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { ConnectionMode } from '@app/shared';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import type { ChangeConnectionModeInput, Connection } from '../../api/botsClient.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { validateExistingPassword } from '../../lib/validation/password.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';

type Field = 'currentPassword' | 'twoFactorCode';
type Errors = Partial<Record<Field, string | undefined>>;

export interface UseModeDialogInput {
  /** The mode the dialog changes the bot to. */
  readonly to: ConnectionMode;
  readonly connectionId: string;
  /** The change was made: the page takes the bot as it is now. */
  readonly onChanged: (connection: Connection) => void;
  /** The answer said the bot is not as the page showed it (another tab changed it): the page closes the question, says these words and reads the bot again. */
  readonly onStale: (words: string) => void;
}

/** Said when the account has no password to prove: the person adds one first. */
export const NO_PASSWORD_CODE = 'NO_PASSWORD';

/**
 * The state and the steps of the dialog that changes how a bot trades. To manual is one press; to automatic the person proves who they are
 * again - the password, and the code when two-factor is on - and the request carries them once and never again: the password is dropped
 * from memory the moment the request is answered, however it was answered, and before the page goes to accept new documents. Every refusal
 * is said in words chosen from its code; the wrong password and the wrong code are under their own fields, with the focus on the first.
 */
export const useModeDialog = ({ to, connectionId, onChanged, onStale }: UseModeDialogInput) => {
  const client = useBotsClient();
  const { user } = useAuth();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const formId = useId();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const [currentPassword, setCurrentPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const needsCode = to === 'auto' && user?.twoFactorEnabled === true;

  /** A question that is closed holds nothing: what was typed in one that was cancelled is not there when it is asked again. */
  const reset = () => {
    setCurrentPassword('');
    setTwoFactorCode('');
    setBackup(false);
    setErrors({});
    setFormError(null);
    setNeedsPassword(false);
  };

  const typed = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'currentPassword') setCurrentPassword(value);
    else setTwoFactorCode(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setTwoFactorCode('');
    setErrors((current) => ({ ...current, twoFactorCode: undefined }));
  };

  const showFailure = (error: unknown) => {
    if (error instanceof ApiError) {
      if (error.code === 'INCORRECT_PASSWORD') {
        setErrors({ currentPassword: describeError(error) });
        focusFirstInvalid();
        return;
      }
      if (error.code === 'INVALID_TWO_FACTOR_CODE' || error.code === 'TWO_FACTOR_CODE_REQUIRED') {
        setErrors({ twoFactorCode: describeError(error) });
        focusFirstInvalid();
        return;
      }
      if (error.code === NO_PASSWORD_CODE) setNeedsPassword(true);
      // Not as the page showed it: another tab changed the mode. The question no longer fits the bot, so the page takes over from here.
      if (error.code === 'MODE_UNCHANGED' || error.code === 'MODE_CHANGED_CONCURRENTLY') {
        onStale(describeError(error));
        return;
      }
    }
    setFormError(describeError(error));
  };

  /** Sends the change. Returns nothing: the page learns of it through `onChanged`. */
  const submit = async () => {
    if (submitting) return;
    setFormError(null);
    setNeedsPassword(false);

    if (to === 'auto') {
      const next: Errors = {
        currentPassword: validateExistingPassword(currentPassword),
        ...(needsCode ? { twoFactorCode: validateSecondFactor(twoFactorCode, backup) } : {}),
      };
      if (Object.values(next).some((message) => message !== undefined)) {
        setErrors(next);
        focusFirstInvalid();
        return;
      }
    }

    const input: ChangeConnectionModeInput =
      to === 'manual'
        ? { mode: 'manual' }
        : {
            mode: 'auto',
            currentPassword,
            ...(needsCode ? { twoFactorCode: normalizeTwoFactorCode(twoFactorCode) } : {}),
          };

    setSubmitting(true);
    try {
      const connection = await client.changeConnectionMode(connectionId, input);
      setCurrentPassword('');
      setTwoFactorCode('');
      onChanged(connection);
    } catch (error) {
      // A password does not stay in memory for another try, whatever the answer was (and the page may be about to leave).
      setCurrentPassword('');
      setTwoFactorCode('');
      if (!redirectOnUnverified(error)) showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  return {
    formId,
    formRef,
    currentPassword,
    twoFactorCode,
    backup,
    errors,
    formError,
    needsPassword,
    needsCode,
    submitting,
    typed,
    changeBackup,
    submit,
    reset,
  };
};
