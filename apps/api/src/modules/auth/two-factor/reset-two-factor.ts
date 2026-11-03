import type { AuditAction } from '@app/shared';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { UserModel } from '../../users/user.model.js';
import { revokeAllSessions } from '../session/sessions.js';

export interface TwoFactorReset {
  readonly userId: string;
  /** False when it was already off: nothing about the secret changed, but every session still ended. */
  readonly wasOn: boolean;
}

/**
 * The way back in for an admin who lost the phone: the operator, with access to the database, turns
 * two-factor OFF for the account (`pnpm admin:reset-2fa <email>`). Nothing in the product can do it
 * for someone else - that is the point: a stranger with the password cannot.
 *
 * Every session of the account ends with it - the person who asks for this has lost control of the
 * second factor, and whoever else is signed in must not be left so. The account is then an admin
 * without two-factor: its admin routes stay closed until it turns it on again from /account.
 *
 * Returns `null` when no account has that address.
 */
export const resetTwoFactor = async (email: string): Promise<TwoFactorReset | null> => {
  const before = await UserModel.findOneAndUpdate(
    { email },
    {
      $set: { twoFactorEnabled: false, twoFactorFailedCount: 0 },
      $unset: {
        twoFactorSecret: 1,
        twoFactorPendingSecret: 1,
        twoFactorPendingUntil: 1,
        twoFactorLastStep: 1,
        twoFactorLockedUntil: 1,
        twoFactorBackupCodes: 1,
      },
      $inc: { sessionVersion: 1 },
    },
    // The document as it was: whether it was on is the answer.
    { returnDocument: 'before' },
  );
  if (before === null) return null;

  await revokeAllSessions(before._id);
  await AuditLogModel.create({
    // Written to the model directly (a script, no request): checked against the list by hand.
    action: 'admin.two_factor_reset' satisfies AuditAction,
    actorUserId: before._id,
    targetType: 'user',
    targetId: before._id.toString(),
    metadata: { via: 'operator_script', wasOn: before.twoFactorEnabled },
  });
  return { userId: before._id.toString(), wasOn: before.twoFactorEnabled };
};
