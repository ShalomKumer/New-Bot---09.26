import { sha256Hex } from '../../../../platform/crypto/random-token.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { UserModel } from '../../../users/user.model.js';
import type { PublicUser, RequestMeta } from '../../auth.types.js';
import { EmailVerificationTokenModel } from '../email-verification-token.model.js';
import {
  EmailAlreadyVerifiedError,
  InvalidVerificationTokenError,
} from '../email-verification.errors.js';

export interface VerifyEmailDependencies {
  readonly audit: AuditService;
}

/**
 * Redeems a link for the SIGNED-IN user, and only if it was issued to this very account and address. The link is
 * consumed atomically, and the write checks that the address is still the one that was proved.
 */
export const createVerifyEmail =
  ({ audit }: VerifyEmailDependencies) =>
  async (user: PublicUser, token: string, meta: RequestMeta): Promise<PublicUser> => {
    const fail = (reason: string): never => {
      audit.record({
        action: 'auth.email_verified',
        outcome: 'failure',
        actorUserId: user.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason },
      });
      throw new InvalidVerificationTokenError();
    };

    if (user.emailVerified) throw new EmailAlreadyVerifiedError();

    const now = new Date();
    const stored = await EmailVerificationTokenModel.findOne({ tokenHash: sha256Hex(token) });
    if (stored === null) return fail('unknown');
    if (stored.userId.toString() !== user.id) return fail('wrong_user');
    if (stored.email !== user.email) return fail('email_changed');
    if (stored.usedAt instanceof Date) return fail('used');
    if (stored.expiresAt.getTime() <= now.getTime()) return fail('expired');

    // Atomic: two concurrent redemptions of one link cannot both succeed.
    const consumed = await EmailVerificationTokenModel.findOneAndUpdate(
      { _id: stored._id, usedAt: null, expiresAt: { $gt: now } },
      { $set: { usedAt: now } },
    );
    if (consumed === null) return fail('used');

    // The address that was checked above must still be the account's: a correction that landed
    // meanwhile (`correctEmail`) must not leave the NEW, unproven address verified by a link that
    // was sent to the old one.
    const written = await UserModel.updateOne(
      { _id: user.id, emailVerified: false, email: stored.email },
      { $set: { emailVerified: true } },
    );
    if (written.matchedCount === 0) return fail('changed_meanwhile');
    // A verified account needs no links at all.
    await EmailVerificationTokenModel.deleteMany({ userId: user.id });

    audit.record({
      action: 'auth.email_verified',
      actorUserId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { ...user, emailVerified: true };
  };
