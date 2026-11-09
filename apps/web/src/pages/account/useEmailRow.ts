import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';
import { validateExistingPassword } from '../../lib/validation/password.js';
import { validateNewEmail } from '../../lib/validation/email.js';

type Field = 'newEmail' | 'currentPassword' | 'twoFactorCode';
type Errors = Partial<Record<Field, string | undefined>>;
export interface EmailRowProps {
  /** False for an account that signs in with Google only: it adds a password before it can change the address. */
  readonly hasPassword: boolean;
  /** The address a change is already waiting on (its link is out), from the account summary. */
  readonly pendingEmail: string | null;
}

/**
 * The state and the steps of changing the account's address: the form, the checks, the request
 * for the link and what to say after it. Null when nobody is signed in.
 */
export const useEmailRow = ({ hasPassword, pendingEmail }: EmailRowProps) => {
  const { user, requestEmailChange } = useAuth();
  const announce = useAnnounce();
  const valueId = useId();

  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(pendingEmail);
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  // Closing the form removes the control that has focus: put it back on the button that opened it.
  const trigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) trigger.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (user === null) return null;

  const open = () => {
    setNewEmail('');
    setCurrentPassword('');
    setTwoFactorCode('');
    setBackup(false);
    setErrors({});
    setFormError(undefined);
    setEditing(true);
  };

  /** Closing takes the password and the code out of the page's memory, whether the request went or not. */
  const close = () => {
    setCurrentPassword('');
    setTwoFactorCode('');
    setEditing(false);
  };

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setTwoFactorCode('');
    setErrors((current) => ({ ...current, twoFactorCode: undefined }));
  };

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'newEmail') setNewEmail(value);
    else if (field === 'currentPassword') setCurrentPassword(value);
    else setTwoFactorCode(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'INCORRECT_PASSWORD') {
      setErrors({ currentPassword: 'הסיסמה הנוכחית שגויה' });
      focusFirstInvalid();
      return;
    }
    if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') {
      setErrors({ newEmail: describeError(error) });
      focusFirstInvalid();
      return;
    }
    if (error instanceof ApiError && error.code === 'EMAIL_NOT_SENT' && user.twoFactorEnabled) {
      // The code was accepted and is spent: the next try needs the next one.
      setTwoFactorCode('');
      setFormError(`${describeError(error)}, עם הקוד הבא מהאפליקציה`);
      return;
    }
    if (
      error instanceof ApiError &&
      (error.code === 'INVALID_TWO_FACTOR_CODE' || error.code === 'TWO_FACTOR_CODE_REQUIRED')
    ) {
      setErrors({ twoFactorCode: describeError(error) });
      focusFirstInvalid();
      return;
    }
    if (invalidFieldsOf(error).has('newEmail')) {
      setErrors({ newEmail: 'כתובת האימייל אינה תקינה, או שהיא זהה לכתובת הנוכחית' });
      focusFirstInvalid();
      return;
    }
    setFormError(describeError(error));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const next: Errors = {
      newEmail: validateNewEmail(newEmail, user.email),
      currentPassword: validateExistingPassword(currentPassword),
      ...(user.twoFactorEnabled
        ? { twoFactorCode: validateSecondFactor(twoFactorCode, backup) }
        : {}),
    };
    if (Object.values(next).some((message) => message !== undefined)) {
      setErrors(next);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      const sentTo = await (user.twoFactorEnabled
        ? requestEmailChange(
            newEmail.trim(),
            currentPassword,
            normalizeTwoFactorCode(twoFactorCode),
          )
        : requestEmailChange(newEmail.trim(), currentPassword));
      setPending(sentTo);
      close();
      announce(`נשלח קישור אישור אל ${sentTo}`);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape' || submitting) return;
    event.preventDefault();
    close();
  };

  return {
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
  };
};
