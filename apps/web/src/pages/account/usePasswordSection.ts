import { useId, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';
import {
  validateChangedPassword,
  validateExistingPassword,
  validatePasswordConfirmation,
} from '../../lib/validation/password.js';

type Field = 'currentPassword' | 'newPassword' | 'confirmation' | 'twoFactorCode';
export const DONE_MESSAGE = 'הסיסמה שונתה. כל המכשירים האחרים נותקו, והדפדפן הזה נשאר מחובר';
type Errors = Partial<Record<Field, string | undefined>>;
export interface PasswordSectionProps {
  /** False for an account that signs in with Google only: there is no password to change. */
  readonly hasPassword: boolean;
}

/**
 * The state and the steps of the password card: the form, the checks, the change and what to say
 * after it. Null when nobody is signed in.
 */
export const usePasswordSection = ({ hasPassword }: PasswordSectionProps) => {
  const { user, account, changePassword, googleAddPasswordUrl } = useAuth();
  const announce = useAnnounce();
  const headingId = useId();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [startError, setStartError] = useState<string | undefined>(undefined);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  if (user === null) return null;

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setTwoFactorCode('');
    setErrors((current) => ({ ...current, twoFactorCode: undefined }));
  };

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'currentPassword') setCurrentPassword(value);
    else if (field === 'newPassword') setNewPassword(value);
    else if (field === 'twoFactorCode') setTwoFactorCode(value);
    else setConfirmation(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
    setDone(false);
  };

  const showFailure = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'INCORRECT_PASSWORD') {
      setErrors({ currentPassword: 'הסיסמה הנוכחית שגויה' });
      focusFirstInvalid();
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
    const fields = invalidFieldsOf(error);
    if (fields.has('currentPassword') || fields.has('newPassword')) {
      setErrors({
        // The one rule the page cannot always check by itself is the address inside the password.
        currentPassword: fields.has('currentPassword') ? 'הסיסמה הנוכחית אינה תקינה' : undefined,
        newPassword: fields.has('newPassword')
          ? 'הסיסמה החדשה אינה עומדת בדרישות. אסור שתכיל את כתובת האימייל של החשבון'
          : undefined,
      });
      focusFirstInvalid();
      return;
    }
    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);
    setDone(false);

    const next: Errors = {
      currentPassword: validateExistingPassword(currentPassword),
      newPassword: validateChangedPassword(currentPassword, newPassword, user.email),
      confirmation: validatePasswordConfirmation(newPassword, confirmation),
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
      if (user.twoFactorEnabled) {
        await changePassword(currentPassword, newPassword, normalizeTwoFactorCode(twoFactorCode));
      } else {
        await changePassword(currentPassword, newPassword);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      setTwoFactorCode('');
      setErrors({});
      setDone(true);
      announce(DONE_MESSAGE);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  return {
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
  };
};
