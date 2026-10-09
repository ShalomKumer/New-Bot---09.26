import type { Types } from 'mongoose';
import { AppError, ConflictError } from '../../platform/http/errors.js';
import { AccountLockedError } from '../auth/auth.service.js';
import { claimPasswordAttempt, clearFailedPasswords } from '../auth/lockout.js';
import { verifyPassword } from '../auth/password.js';

/** A wrong current password. Not a 401: the caller IS signed in, and a 401 means "sign in again". */
export class IncorrectPasswordError extends AppError {
  constructor() {
    super('The current password is incorrect', 400, 'INCORRECT_PASSWORD');
  }
}

/** A Google-only account has no password to ask for (adding one is its own action - see docs/account.md). */
export class NoPasswordError extends ConflictError {
  constructor() {
    super('This account signs in with Google and has no password', 'NO_PASSWORD');
  }
}

/** Called with the reason (and extra context) just before a refusal is thrown - for the audit log. */
export type RefuseHook = (reason: string, extra?: Record<string, unknown>) => void;

/**
 * Makes a signed-in person prove the account's password again before something that matters
 * (changing the password, turning two-factor on or off).
 *
 * The same lock as the login page: a stolen session is no faster at guessing than a stranger. The
 * attempt is claimed BEFORE the password is looked at (see `claimPasswordAttempt`), so guesses sent
 * at the same moment cannot all be checked; a locked account is refused by the claim itself. A right
 * password forgives the guesses before it and lifts the lock this very attempt may have set.
 *
 * Returns the hash that was checked, so a caller can make its own write conditional on the password
 * still being that one. Throws `NoPasswordError`, `AccountLockedError` or `IncorrectPasswordError`,
 * calling `refuse` first.
 */
export const proveCurrentPassword = async (
  user: { readonly _id: Types.ObjectId; readonly passwordHash?: string | null | undefined },
  password: string,
  refuse: RefuseHook,
): Promise<string> => {
  const hash = user.passwordHash;
  if (typeof hash !== 'string') {
    refuse('no_password');
    throw new NoPasswordError();
  }

  const attempt = await claimPasswordAttempt(user._id);
  if (attempt === null) {
    refuse('locked');
    throw new AccountLockedError();
  }

  if (!(await verifyPassword(hash, password))) {
    refuse('wrong_password', {
      failedLoginCount: attempt.failedLoginCount,
      locked: attempt.locked,
    });
    throw new IncorrectPasswordError();
  }
  await clearFailedPasswords(user._id);
  return hash;
};
