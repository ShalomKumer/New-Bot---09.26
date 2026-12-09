import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import type { RealMoneyProofInput } from '../../api/botsClient.js';
import { validateExistingPassword } from '../../lib/validation/password.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';

export type ProofField = 'currentPassword' | 'twoFactorCode';
type Errors = Partial<Record<ProofField, string | undefined>>;

/** What the fields of the proof need from the state that holds them. */
export interface RealMoneyProofState {
  readonly currentPassword: string;
  readonly twoFactorCode: string;
  readonly backup: boolean;
  readonly errors: Errors;
  readonly typed: (field: ProofField) => (event: ChangeEvent<HTMLInputElement>) => void;
  readonly changeBackup: (backup: boolean) => void;
  /** Checks both fields the way the API will. Says what is wrong under each and returns `undefined`, or returns the proof to send. */
  readonly check: () => RealMoneyProofInput | undefined;
  /** Drops both from memory: a password never stays for another try, and a code is good once. */
  readonly clear: () => void;
  /** Puts the API's refusal under the field it is about. Returns `false` when the refusal is about something else. */
  readonly showFailure: (error: unknown) => boolean;
}

/**
 * The state of the two fields that prove a person is at the keyboard (the password and a two-factor code), for every form that puts a real
 * key or a real account on a bot of the real exchange. They travel in the request that carries the key, once: the caller clears them
 * whatever the answer was, so a password is not held for another try and a code - which the server accepts once - is never offered twice.
 */
export const useRealMoneyProof = (): RealMoneyProofState => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  const typed = (field: ProofField) => (event: ChangeEvent<HTMLInputElement>) => {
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

  const check = (): RealMoneyProofInput | undefined => {
    const next: Errors = {
      currentPassword: validateExistingPassword(currentPassword),
      twoFactorCode: validateSecondFactor(twoFactorCode, backup),
    };
    setErrors(next);
    if (next.currentPassword !== undefined || next.twoFactorCode !== undefined) return undefined;
    return { currentPassword, twoFactorCode: normalizeTwoFactorCode(twoFactorCode) };
  };

  const clear = () => {
    setCurrentPassword('');
    setTwoFactorCode('');
  };

  const showFailure = (error: unknown): boolean => {
    if (!(error instanceof ApiError)) return false;
    if (error.code === 'INCORRECT_PASSWORD') {
      setErrors({ currentPassword: describeError(error) });
      return true;
    }
    if (error.code === 'INVALID_TWO_FACTOR_CODE' || error.code === 'TWO_FACTOR_CODE_REQUIRED') {
      setErrors({ twoFactorCode: describeError(error) });
      return true;
    }
    return false;
  };

  return {
    currentPassword,
    twoFactorCode,
    backup,
    errors,
    typed,
    changeBackup,
    check,
    clear,
    showFailure,
  };
};
