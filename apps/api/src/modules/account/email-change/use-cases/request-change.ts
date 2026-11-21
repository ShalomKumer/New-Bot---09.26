import { randomUrlSafeToken, sha256Hex } from '../../../../platform/crypto/random-token.js';
import { UnauthorizedError, ValidationError } from '../../../../platform/http/errors.js';
import type { Logger } from '../../../../platform/logger.js';
import type { LetterMailer } from '../../../../platform/mail/letter/letter-mailer.js';
import type { AuditService } from '../../../audit/audit.service.js';
import type { RequestMeta } from '../../../auth/auth.types.js';
import { proveCurrentPassword } from '../../../auth/password/current-password.js';
import {
  auditingRefusal,
  TwoFactorCodeRequiredError,
  type TwoFactorService,
} from '../../../auth/two-factor/two-factor.service.js';
import { AccountChangedError, EmailTakenError } from '../../../users/user.errors.js';
import { UserModel } from '../../../users/user.model.js';
import type { RequestEmailChangeInput } from '../../account.schemas.js';
import { emailChangeConfirmEmail } from '../email-change-emails.js';
import { EmailChangeTokenModel } from '../email-change-token.model.js';
import {
  EMAIL_CHANGE_COOLDOWN_SECONDS,
  EMAIL_CHANGE_TTL_MINUTES,
} from '../email-change.constants.js';
import { EmailChangeCooldownError, EmailChangeNotSentError } from '../email-change.errors.js';

export interface RequestChangeDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly twoFactor: TwoFactorService;
  /** The link into our own web app that confirms the change; the host is never taken from the request. */
  readonly confirmUrl: (token: string) => string;
}

/**
 * Asks for the address of the signed-in account to be changed: the person is proved (the current password on the login
 * lock, and the code when two-factor is on), the cooldown is one atomic claim made before the code is looked at, and a
 * single-use link goes to the NEW address. Nothing about the account changes yet; anything that goes wrong gives the
 * claim back.
 */
export const createRequestChange =
  ({ audit, logger, mailer, twoFactor, confirmUrl }: RequestChangeDependencies) =>
  async (
    userId: string,
    input: RequestEmailChangeInput,
    meta: RequestMeta,
  ): Promise<{ readonly pendingEmail: string }> => {
    const fail = (reason: string, extra: Record<string, unknown> = {}): void => {
      audit.record({
        action: 'account.email_change_request',
        outcome: 'failure',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason, ...extra },
      });
    };

    const user = await UserModel.findById(userId).select('+passwordHash');
    if (user === null || user.status !== 'active') throw new UnauthorizedError();
    // An account with two-factor on needs its code too: asked for before anything is counted.
    if (user.twoFactorEnabled && input.twoFactorCode === undefined) {
      fail('two_factor_code_required');
      throw new TwoFactorCodeRequiredError();
    }

    // The same lock as the login page: a stolen session is no faster at guessing than a stranger.
    // A Google-only account has no password to prove, so it is refused here (`NO_PASSWORD`): it adds
    // one first (docs/account.md, "Google-only accounts").
    await proveCurrentPassword(user, input.currentPassword, fail);

    // The checks that need no code, before one is spent on a request that cannot go through.
    if (input.newEmail === user.email) {
      fail('same_email');
      throw new ValidationError([
        { path: 'newEmail', message: 'must differ from your current address' },
      ]);
    }
    if ((await UserModel.exists({ email: input.newEmail })) !== null) {
      fail('email_taken');
      throw new EmailTakenError();
    }
    // The cooldown is one atomic claim, made BEFORE the code is looked at: two requests at the same
    // moment cannot both pass it, and the one that loses it has spent no code. Anything that goes wrong
    // from here gives the claim back, so a refused code or a mail that did not leave does not lock the
    // person out for a minute. (A code that was accepted stays spent, though: with two-factor on, a
    // mail that did not leave costs the code - the next one from the app, or one of the ten.)
    // nothing but a retry.
    const now = new Date();
    const claimed = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        status: 'active',
        sessionVersion: user.sessionVersion,
        $or: [
          { emailChangeSentAt: null },
          {
            emailChangeSentAt: {
              $lte: new Date(now.getTime() - EMAIL_CHANGE_COOLDOWN_SECONDS * 1000),
            },
          },
        ],
      },
      { $set: { emailChangeSentAt: now } },
    );
    if (claimed === null) {
      // Either the cooldown holds or the account moved under this request (a reset, a sign-out of the
      // other devices, two-factor on or off): only the first is "wait a minute".
      const unchanged = await UserModel.exists({
        _id: user._id,
        status: 'active',
        sessionVersion: user.sessionVersion,
      });
      if (unchanged === null) {
        fail('changed_meanwhile');
        throw new AccountChangedError();
      }
      fail('cooldown');
      throw new EmailChangeCooldownError();
    }
    // Undoes this request: the claim first (it is what would lock the person out), then the link it
    // made, by its own hash. (An older link of the account goes when this request makes its own: asking
    // again replaces it, and a request that fails after that leaves none.) Nothing here may hide the
    // error that brought us here.
    const giveBack = async (tokenHash?: string): Promise<void> => {
      try {
        await UserModel.updateOne(
          { _id: user._id, emailChangeSentAt: now },
          { $unset: { emailChangeSentAt: 1 } },
        );
        if (tokenHash !== undefined) await EmailChangeTokenModel.deleteOne({ tokenHash });
      } catch (error) {
        logger.error({ err: error, userId }, 'Failed to undo an email-change request');
      }
    };

    // The second factor, last of the checks: a code is spent only on a request that can go through.
    const { twoFactorCode } = input;
    if (user.twoFactorEnabled && twoFactorCode !== undefined) {
      try {
        await auditingRefusal(() => twoFactor.verifyCode(user._id, twoFactorCode), fail);
      } catch (error) {
        await giveBack();
        throw error;
      }
    }

    const token = randomUrlSafeToken(32);
    const tokenHash = sha256Hex(token);
    // One moment for the row and the mail, so the time the mail shows is the one the link dies at.
    const expiresAt = new Date(now.getTime() + EMAIL_CHANGE_TTL_MINUTES * 60 * 1000);
    try {
      // Only the newest link works: a stale one in an older email must die now.
      await EmailChangeTokenModel.deleteMany({ userId: user._id });
      await EmailChangeTokenModel.create({
        userId: user._id,
        tokenHash,
        fromEmail: user.email,
        newEmail: input.newEmail,
        sessionVersion: user.sessionVersion,
        expiresAt,
      });
    } catch (error) {
      await giveBack(tokenHash);
      throw error;
    }

    try {
      await mailer.send(
        emailChangeConfirmEmail(
          input.newEmail,
          confirmUrl(token),
          EMAIL_CHANGE_TTL_MINUTES,
          expiresAt,
        ),
      );
    } catch (error) {
      // A link nobody received is worth nothing, and the person should be able to ask again at once.
      logger.error({ err: error, userId }, 'Failed to send the email-change confirmation');
      await giveBack(tokenHash);
      fail('mail_failed');
      throw new EmailChangeNotSentError();
    }

    audit.record({
      action: 'account.email_change_request',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { pendingEmail: input.newEmail };
  };
