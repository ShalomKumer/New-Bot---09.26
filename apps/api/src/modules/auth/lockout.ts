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

export interface PasswordAttempt {
  /** The count including this attempt. */
  readonly failedLoginCount: number;
  /** True when this attempt reached the limit: the account is locked from this write on. */
  readonly locked: boolean;
}

/**
 * Takes one place in the account's allowance of password attempts - BEFORE the password is looked
 * at. Everything that asks for a password (signing in, and changing it while signed in) goes
 * through here, so a stolen session cannot guess any faster than a stranger at the login page.
 *
 * It is one atomic update: it counts the attempt, and when that count reaches the limit it sets the
 * lock in the same write. Guesses sent at the same moment each take their own number, so only
 * `MAX_FAILED_LOGINS` of them are ever checked; the rest find the account locked and get `null`.
 * (Counting after the check, as this once did, let every guess already in flight be checked.)
 *
 * A caller whose password turns out right must call `clearFailedPasswords`: the attempt was counted
 * and the lock may have been set on the way in. A caller that dies between here and the check leaves
 * the attempt counted, which is the safe way round.
 *
 * Returns `null` when the account is locked (or gone) - nothing was counted, nothing may be checked.
 * The count is not reset when a lock runs out: the first wrong guess after it locks again.
 */
export const claimPasswordAttempt = async (
  userId: Types.ObjectId,
  now: Date = new Date(),
): Promise<PasswordAttempt | null> => {
  const lockedUntil = new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000);
  const claimed = await UserModel.findOneAndUpdate(
    // Not locked now: no lock, a null one, or one that has run out.
    { _id: userId, lockedUntil: { $not: { $gt: now } } },
    [
      // `$ifNull`: an account written before the counter existed starts from zero.
      { $set: { failedLoginCount: { $add: [{ $ifNull: ['$failedLoginCount', 0] }, 1] } } },
      {
        $set: {
          lockedUntil: {
            $cond: [
              { $gte: ['$failedLoginCount', MAX_FAILED_LOGINS] },
              lockedUntil,
              '$lockedUntil',
            ],
          },
        },
      },
    ],
    // Mongoose 9 does not cast a pipeline and refuses one unless it is asked for.
    { returnDocument: 'after', updatePipeline: true },
  ).select('+failedLoginCount');
  if (claimed === null) return null;

  return {
    failedLoginCount: claimed.failedLoginCount,
    locked: claimed.failedLoginCount >= MAX_FAILED_LOGINS,
  };
};

/** The password was proven: forgive the guesses that were counted, and lift a lock the count set. */
export const clearFailedPasswords = async (userId: Types.ObjectId): Promise<void> => {
  await UserModel.updateOne(
    { _id: userId },
    { $set: { failedLoginCount: 0 }, $unset: { lockedUntil: 1 } },
  );
};
