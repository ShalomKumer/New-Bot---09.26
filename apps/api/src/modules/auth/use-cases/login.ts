import type { AuditService } from '../../audit/audit.service.js';
import { UserModel } from '../../users/user.model.js';
import type { LoginInput } from '../auth.schemas.js';
import {
  AccountLockedError,
  AccountSuspendedError,
  InvalidCredentialsError,
} from '../auth.errors.js';
import type { RequestMeta, SessionIssuer, SignInOutcome } from '../auth.types.js';
import { claimPasswordAttempt, clearFailedPasswords } from '../password/lockout.js';
import { getDummyHash, verifyPassword } from '../password/password.js';

export interface LoginDependencies {
  readonly audit: AuditService;
  readonly startSignIn: SessionIssuer['startSignIn'];
}

/**
 * Signs in with an email and a password. The attempt is claimed on the lock BEFORE the password is looked at; a wrong
 * one counts, a right one forgives the earlier guesses; and what follows is `startSignIn` (a session, or a two-factor
 * challenge).
 */
export const createLogin =
  ({ audit, startSignIn }: LoginDependencies) =>
  async (input: LoginInput, meta: RequestMeta): Promise<SignInOutcome> => {
    const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');

    if (user === null || typeof user.passwordHash !== 'string') {
      // Burn the same time a real password check would, then fail identically.
      await verifyPassword(await getDummyHash(), input.password);
      audit.record({
        action: 'auth.login',
        outcome: 'failure',
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason: 'unknown_email_or_no_password' },
      });
      throw new InvalidCredentialsError();
    }

    // The attempt is claimed BEFORE the password is looked at (see `claimPasswordAttempt`): a
    // lock set by the guesses in flight stops the rest of them, and a locked account is refused
    // by the claim itself.
    const attempt = await claimPasswordAttempt(user._id);
    if (attempt === null) {
      audit.record({
        action: 'auth.login',
        outcome: 'failure',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason: 'locked' },
      });
      throw new AccountLockedError();
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (!passwordOk) {
      audit.record({
        action: 'auth.login',
        outcome: 'failure',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: {
          reason: 'wrong_password',
          failedLoginCount: attempt.failedLoginCount,
          locked: attempt.locked,
        },
      });
      throw new InvalidCredentialsError();
    }

    if (user.status !== 'active') {
      // The password was right: the guesses before it are forgiven, whatever the answer is.
      await clearFailedPasswords(user._id);
      audit.record({
        action: 'auth.login',
        outcome: 'failure',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason: 'suspended' },
      });
      throw new AccountSuspendedError();
    }

    // With two-factor on, signing in is not done yet: `lastLoginAt` is stamped when the code is.
    await UserModel.updateOne(
      { _id: user._id },
      {
        $set: {
          failedLoginCount: 0,
          ...(user.twoFactorEnabled ? {} : { lastLoginAt: new Date() }),
        },
        $unset: { lockedUntil: 1 },
      },
    );

    audit.record({
      action: user.twoFactorEnabled ? 'auth.two_factor_challenge' : 'auth.login',
      actorUserId: user._id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return startSignIn(user, meta);
  };
