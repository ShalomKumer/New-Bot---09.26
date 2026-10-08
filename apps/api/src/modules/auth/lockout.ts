import type { Types } from 'mongoose';
import { UserModel } from '../users/user.model.js';

/** Lock the account after this many consecutive failures... */
export const MAX_FAILED_LOGINS = 5;
/** ...for this long. Long enough to kill online guessing, short enough not to punish a typo. */
export const LOCKOUT_MINUTES = 15;

export const isLockedOut = (
  user: { readonly lockedUntil?: Date | null | undefined },
  now: Date = new Date(),
): boolean => user.lockedUntil instanceof Date && user.lockedUntil > now;

export interface FailedAttempt {
  readonly failedLoginCount: number;
  readonly locked: boolean;
}

/**
 * Counts one wrong password against the account and locks it at the limit. Everything that asks
 * for a password - signing in, and changing it while signed in - goes through here, so a stolen
 * session cannot be used to guess the password any faster than a stranger at the login page.
 *
 * The count moves with one atomic `$inc`: guesses sent in parallel cannot all read the same count
 * and each write back the same value.
 */
export const recordFailedPassword = async (userId: Types.ObjectId): Promise<FailedAttempt> => {
  const updated = await UserModel.findOneAndUpdate(
    { _id: userId },
    { $inc: { failedLoginCount: 1 } },
    { returnDocument: 'after' },
  ).select('+failedLoginCount');
  if (updated === null) return { failedLoginCount: 0, locked: false };

  const failedLoginCount = updated.failedLoginCount;
  const locked = failedLoginCount >= MAX_FAILED_LOGINS;
  if (locked) {
    await UserModel.updateOne(
      { _id: userId },
      { $set: { lockedUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) } },
    );
  }
  return { failedLoginCount, locked };
};
