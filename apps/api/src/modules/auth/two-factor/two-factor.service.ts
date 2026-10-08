import type { Types } from 'mongoose';
import {
  decryptSecret,
  encryptSecret,
  loadEncryptionKey,
  type EncryptedSecret,
} from '../../../platform/crypto/secret-box.js';
import type { Env } from '../../../platform/env.js';
import { AppError } from '../../../platform/http/errors.js';
import { UserModel } from '../../users/user.model.js';
import { AccountLockedError } from '../auth.service.js';
import { claimTwoFactorAttempt, type CodeAttempt } from '../lockout.js';
import { matchTotp } from './totp.js';

/** A code that is not good: wrong, or already used. One answer for both, so nothing is confirmed. */
export class TwoFactorRefusedError extends AppError {
  readonly reason: 'wrong_code' | 'replayed';
  readonly attempt: CodeAttempt;

  constructor(reason: 'wrong_code' | 'replayed', attempt: CodeAttempt) {
    super('The code is incorrect or was already used', 400, 'INVALID_TWO_FACTOR_CODE');
    this.reason = reason;
    this.attempt = attempt;
  }
}

/** The request needs the six-digit code of an account that has two-factor on, and carries none. */
export class TwoFactorCodeRequiredError extends AppError {
  constructor() {
    super('A two-factor code is required', 400, 'TWO_FACTOR_CODE_REQUIRED');
  }
}

/** For the audit log: why a code was refused, as a short word. */
export const refusalReason = (error: unknown): string | null => {
  if (error instanceof AccountLockedError) return 'two_factor_locked';
  if (error instanceof TwoFactorRefusedError) return error.reason;
  return null;
};

/**
 * Runs a code check and, when it refuses, hands the reason to `refuse` (the caller's audit entry) before
 * throwing the same error on. One place for what every caller of a code check does with a refusal.
 */
export const auditingRefusal = async <T>(
  check: () => Promise<T>,
  refuse: (reason: string) => void,
): Promise<T> => {
  try {
    return await check();
  } catch (error) {
    const reason = refusalReason(error);
    if (reason !== null) refuse(reason);
    throw error;
  }
};

/**
 * What the sealed secret is bound to: the account that owns it. A ciphertext copied onto another
 * account does not decrypt. The pending secret and the live one share the context, so promoting one
 * to the other is a plain copy of the same bytes.
 */
export const twoFactorSecretContext = (userId: Types.ObjectId | string): string =>
  `user:${String(userId)}:twoFactorSecret`;

interface StoredSecret {
  readonly v: number;
  readonly iv: string;
  readonly ciphertext: string;
  readonly tag: string;
}

const toEncrypted = (stored: StoredSecret): EncryptedSecret => ({
  v: 1,
  iv: stored.iv,
  ciphertext: stored.ciphertext,
  tag: stored.tag,
});

export interface TwoFactorService {
  /** Seals a base32 secret for storage on this account. */
  seal(userId: Types.ObjectId | string, secretBase32: string): EncryptedSecret;
  /** The base32 secret of a stored value. Throws `DecryptionFailedError` if it is not this account's. */
  open(userId: Types.ObjectId | string, stored: StoredSecret): string;
  /**
   * Proves a code for an account that has two-factor ON, and spends it.
   *
   * The attempt is claimed on the code lock BEFORE the code is looked at (the same rule as the
   * password, `lockout.ts`), so codes sent at the same moment cannot all be checked. A right code is
   * then spent in one write that also forgives the count: a step at or below the newest one already
   * accepted is refused, so a code seen once cannot be used again inside its window.
   *
   * Throws `AccountLockedError` (the lock), `TwoFactorRefusedError` (wrong, or already used).
   */
  verifyCode(userId: Types.ObjectId, code: string, now?: Date): Promise<void>;
  /**
   * For the first code of a setup: claims the attempt and checks the code against the secret being
   * set up. It spends NOTHING - the caller's own write turns two-factor on and records the step it
   * returns, in one go. Same throws as `verifyCode`.
   */
  checkSetupCode(
    userId: Types.ObjectId,
    secretBase32: string,
    code: string,
    now?: Date,
  ): Promise<number>;
}

export const createTwoFactorService = ({ env }: { env: Env }): TwoFactorService => {
  const key = loadEncryptionKey(env.ENCRYPTION_KEY);

  const seal: TwoFactorService['seal'] = (userId, secretBase32) =>
    encryptSecret(key, secretBase32, twoFactorSecretContext(userId));

  const open: TwoFactorService['open'] = (userId, stored) =>
    decryptSecret(key, toEncrypted(stored), twoFactorSecretContext(userId));

  /** Claims the attempt, then matches. Returns the step and the attempt that was claimed. */
  const claimAndMatch = async (
    userId: Types.ObjectId,
    secretBase32: string,
    code: string,
    now: Date,
  ): Promise<{ step: number; attempt: CodeAttempt }> => {
    const attempt = await claimTwoFactorAttempt(userId, now);
    if (attempt === null) throw new AccountLockedError();
    const step = matchTotp(secretBase32, code, now.getTime());
    if (step === null) throw new TwoFactorRefusedError('wrong_code', attempt);
    return { step, attempt };
  };

  return {
    seal,
    open,

    async verifyCode(userId, code, now = new Date()) {
      // The secret is read after the claim, so a locked account costs no decryption.
      const attempt = await claimTwoFactorAttempt(userId, now);
      if (attempt === null) throw new AccountLockedError();

      const user = await UserModel.findById(userId).select('+twoFactorSecret');
      if (user === null || !user.twoFactorEnabled || !user.twoFactorSecret) {
        throw new TwoFactorRefusedError('wrong_code', attempt);
      }
      const step = matchTotp(open(userId, user.twoFactorSecret), code, now.getTime());
      if (step === null) throw new TwoFactorRefusedError('wrong_code', attempt);

      // Spend the step. `$not $gte` also matches an account that has never accepted a code.
      const spent = await UserModel.findOneAndUpdate(
        { _id: userId, twoFactorLastStep: { $not: { $gte: step } } },
        {
          $set: { twoFactorLastStep: step, twoFactorFailedCount: 0 },
          $unset: { twoFactorLockedUntil: 1 },
        },
      );
      if (spent === null) throw new TwoFactorRefusedError('replayed', attempt);
    },

    async checkSetupCode(userId, secretBase32, code, now = new Date()) {
      return (await claimAndMatch(userId, secretBase32, code, now)).step;
    },
  };
};
