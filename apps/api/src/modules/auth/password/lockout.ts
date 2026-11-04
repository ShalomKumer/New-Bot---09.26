import type { Types } from 'mongoose';
import { UserModel } from '../../users/user.model.js';

/** Lock the account after this many consecutive failures... */
export const MAX_FAILED_LOGINS = 5;
/** ...for this long. Long enough to kill online guessing, short enough not to punish a typo. */
export const LOCKOUT_MINUTES = 15;

export interface Attempt {
  /** The count including this attempt. */
  readonly failedLoginCount: number;
  /** True when this attempt reached the limit: the account is locked from this write on. */
  readonly locked: boolean;
}
export type PasswordAttempt = Attempt;
export type CodeAttempt = Attempt;

/** The two places an account keeps a count and a lock: one for passwords, one for 2FA codes. */
interface LockFields {
  readonly count: 'failedLoginCount' | 'twoFactorFailedCount';
  readonly lockedUntil: 'lockedUntil' | 'twoFactorLockedUntil';
}
const PASSWORD_LOCK: LockFields = { count: 'failedLoginCount', lockedUntil: 'lockedUntil' };
const CODE_LOCK: LockFields = {
  count: 'twoFactorFailedCount',
  lockedUntil: 'twoFactorLockedUntil',
};

/**
 * The one atomic update both locks share: it counts the attempt and, when the count reaches the limit, sets the lock in
 * the same write. `null` when the account is locked (or gone). The two claims below say how each caller uses it.
 */
const claimAttempt = async (
  userId: Types.ObjectId,
  fields: LockFields,
  now: Date,
): Promise<Attempt | null> => {
  const lockedUntil = new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000);
  const claimed = await UserModel.findOneAndUpdate(
    // Not locked now: no lock, a null one, or one that has run out.
    { _id: userId, [fields.lockedUntil]: { $not: { $gt: now } } },
    [
      // `$ifNull`: an account written before the counter existed starts from zero.
      { $set: { [fields.count]: { $add: [{ $ifNull: [`$${fields.count}`, 0] }, 1] } } },
      {
        $set: {
          [fields.lockedUntil]: {
            $cond: [
              { $gte: [`$${fields.count}`, MAX_FAILED_LOGINS] },
              lockedUntil,
              `$${fields.lockedUntil}`,
            ],
          },
        },
      },
    ],
    // Mongoose 9 does not cast a pipeline and refuses one unless it is asked for.
    { returnDocument: 'after', updatePipeline: true },
  ).select(`+${fields.count}`);
  if (claimed === null) return null;

  const count = claimed[fields.count];
  return { failedLoginCount: count, locked: count >= MAX_FAILED_LOGINS };
};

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
 * The filter of this update is the ONLY place that decides whether an account is locked: callers do
 * not read `lockedUntil` themselves, so there is no second rule to drift.
 * The count is not reset when a lock runs out: the first wrong guess after it locks again.
 */
export const claimPasswordAttempt = (
  userId: Types.ObjectId,
  now: Date = new Date(),
): Promise<PasswordAttempt | null> => claimAttempt(userId, PASSWORD_LOCK, now);

/** The password was proven: forgive the guesses that were counted, and lift a lock the count set. */
export const clearFailedPasswords = async (userId: Types.ObjectId): Promise<void> => {
  await UserModel.updateOne(
    { _id: userId },
    { $set: { failedLoginCount: 0 }, $unset: { lockedUntil: 1 } },
  );
};

/**
 * The same claim for the six-digit code of two-factor authentication, on a count and a lock of its
 * own: a right PASSWORD must not hand a guesser fresh attempts at the code, and a wrong code must
 * not lock the password. Everything that asks for a code claims here first (`two-factor.service.ts`).
 * There is no separate "clear": a right code resets the count in the same write that spends its
 * time step, so a code cannot be both forgiven and replayed.
 */
export const claimTwoFactorAttempt = (
  userId: Types.ObjectId,
  now: Date = new Date(),
): Promise<CodeAttempt | null> => claimAttempt(userId, CODE_LOCK, now);
