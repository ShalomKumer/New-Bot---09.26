import { isDuplicateKeyOn } from '../../../../platform/db/mongo-errors.js';
import { UnauthorizedError, ValidationError } from '../../../../platform/http/errors.js';
import type { Logger } from '../../../../platform/logger.js';
import { whyAddressIsUnavailable } from '../../../account/email-change/address-availability.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { AccountChangedError, EmailTakenError } from '../../../users/user.errors.js';
import { UserModel } from '../../../users/user.model.js';
import type { PublicUser, RequestMeta } from '../../auth.types.js';
import { proveCurrentPassword } from '../../password/current-password.js';
import { PasswordResetTokenModel } from '../../password-reset/password-reset-token.model.js';
import { EmailAlreadyVerifiedError } from '../email-verification.errors.js';
import type { CorrectEmailInput } from '../email-verification.schemas.js';

export interface CorrectEmailDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
  /** The use case that issues a link and mails it (`send.ts`). */
  readonly send: (user: PublicUser, meta: RequestMeta) => Promise<void>;
}

/**
 * Corrects the address of a signed-in account that has NOT verified it yet. The current password is proved on the login
 * lock, the address moves in one atomic write that only matches a still unverified account on the address that was
 * read, and a fresh link goes to the new address (which stays unverified until it is opened).
 */
export const createCorrectEmail =
  ({ audit, logger, send }: CorrectEmailDependencies) =>
  async (current: PublicUser, input: CorrectEmailInput, meta: RequestMeta): Promise<PublicUser> => {
    const fail = (reason: string, extra: Record<string, unknown> = {}): void => {
      audit.record({
        action: 'auth.email_corrected',
        outcome: 'failure',
        actorUserId: current.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason, ...extra },
      });
    };

    const user = await UserModel.findById(current.id).select('+passwordHash');
    if (user === null || user.status !== 'active') throw new UnauthorizedError();
    // A verified account changes its address through the account page, which asks for more.
    if (user.emailVerified) {
      fail('already_verified');
      throw new EmailAlreadyVerifiedError();
    }

    // The same lock as the login page: a stolen session is no faster at guessing than a stranger.
    const provedHash = await proveCurrentPassword(user, input.currentPassword, fail);

    if (input.email === user.email) {
      fail('same_email');
      throw new ValidationError([
        { path: 'email', message: 'must differ from your current address' },
      ]);
    }
    // Said plainly, like registering with it: the address is as free or as taken as it is there, and
    // an address held for its owner's "this was not me" link counts as taken - moving here proves no
    // inbox (`whyAddressIsUnavailable`).
    const unavailable = await whyAddressIsUnavailable(input.email);
    if (unavailable !== null) {
      fail(unavailable);
      throw new EmailTakenError();
    }

    let written;
    try {
      written = await UserModel.updateOne(
        {
          _id: user._id,
          status: 'active',
          emailVerified: false,
          email: user.email,
          // The password that was just proved is still the account's.
          passwordHash: provedHash,
          // Two-factor is only offered to a verified account, so a real unverified one never has
          // it. If one ever did, a code would be owed that this route does not ask for: refuse.
          twoFactorEnabled: { $ne: true },
        },
        { $set: { email: input.email } },
      );
    } catch (error) {
      if (isDuplicateKeyOn(error, 'email')) {
        fail('email_taken_meanwhile');
        throw new EmailTakenError();
      }
      throw error;
    }
    if (written.matchedCount === 0) {
      fail('changed_meanwhile');
      throw new AccountChangedError();
    }

    // The record comes first: the address has moved, and nothing below may leave it unrecorded.
    audit.record({
      action: 'auth.email_corrected',
      actorUserId: current.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { from: user.email, to: input.email },
    });
    // Every link made for the old address is worthless now: `send` below replaces the verification
    // ones, and a reset link fails its own address check, so this is tidying - it must not turn a
    // correction that happened into an error the person would retry.
    await PasswordResetTokenModel.deleteMany({ userId: user._id }).catch((error: unknown) => {
      logger.error({ err: error, userId: current.id }, 'Failed to remove the old reset links');
    });

    const corrected: PublicUser = { ...current, email: input.email };
    // The address has moved whether or not the mail goes out: a mail outage must not turn this into
    // a failure the person would retry. They can ask for the link again (`resend`), as after registering.
    try {
      await send(corrected, meta);
    } catch (error) {
      logger.error({ err: error, userId: current.id }, 'Failed to send the verification email');
    }
    return corrected;
  };
