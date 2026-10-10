import { randomBytes } from 'node:crypto';
import { sha256Hex } from '../../../platform/crypto/random-token.js';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import type { Env } from '../../../platform/env.js';
import { AppError, UnauthorizedError, ValidationError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { Mailer, OutgoingEmail } from '../../../platform/mail/mailer.js';
import { AccountChangedError } from '../../account/account.service.js';
import { proveCurrentPassword } from '../../account/current-password.js';
import { whyAddressIsUnavailable } from '../../account/email-change/address-availability.js';
import { EmailTakenError } from '../../account/email-change/email-change.service.js';
import { createAuditService } from '../../audit/audit.service.js';
import { UserModel } from '../../users/user.model.js';
import type { PublicUser, RequestMeta } from '../auth.service.js';
import { PasswordResetTokenModel } from '../password-reset/password-reset-token.model.js';
import { EmailVerificationTokenModel } from './email-verification-token.model.js';
import type { CorrectEmailInput } from './email-verification.schemas.js';

export const EMAIL_VERIFICATION_TTL_HOURS = 24;
/** Minimum gap between two verification emails to the same account. */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * One error for every kind of bad token - unknown, expired, already used, or
 * belonging to someone else. Telling them apart would let a caller probe
 * which tokens exist.
 */
export class InvalidVerificationTokenError extends AppError {
  constructor() {
    super(
      'This verification link is invalid, expired, or already used',
      400,
      'INVALID_VERIFICATION_TOKEN',
    );
  }
}

export class EmailAlreadyVerifiedError extends AppError {
  constructor() {
    super('This email address is already verified', 409, 'EMAIL_ALREADY_VERIFIED');
  }
}

export class VerificationCooldownError extends AppError {
  constructor() {
    super(
      'A verification email was sent a moment ago; please wait before requesting another',
      429,
      'VERIFICATION_COOLDOWN',
    );
  }
}

export interface EmailVerificationService {
  /**
   * Issues a fresh link (every older one stops working) and emails it.
   * Rejects when the email cannot be sent; the caller decides what that means.
   */
  send(user: PublicUser, meta: RequestMeta): Promise<void>;
  /** `send` for a user who asked again: refuses verified accounts and enforces the cooldown. */
  resend(user: PublicUser, meta: RequestMeta): Promise<void>;
  /**
   * Redeems a link for the SIGNED-IN user. The link must have been issued to
   * this very account and address: proving you can read an inbox is not
   * enough, you must also be the person who registered with it. That closes
   * the classic pre-hijack, where an attacker registers with the victim's
   * email and waits for the victim to click the link.
   */
  verify(user: PublicUser, token: string, meta: RequestMeta): Promise<PublicUser>;
  /**
   * Corrects the address of a signed-in account that has NOT verified it yet - the person who
   * mistyped it at registration. It proves the person the way an email change does (the current
   * password, on the login lock), moves the address in one atomic write that only matches a still
   * unverified account on the address that was read, and mails a fresh link to the new address. The
   * address stays unverified until that link is opened: nothing here proves the inbox. Every link
   * issued for the old address dies. Sessions are NOT ended: an unverified account has nothing to
   * protect yet, and signing the person out mid-correction would only be in their way.
   */
  correctEmail(user: PublicUser, input: CorrectEmailInput, meta: RequestMeta): Promise<PublicUser>;
}

export interface EmailVerificationDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: Mailer;
}

const verificationEmail = (user: PublicUser, url: string): OutgoingEmail => {
  const hours = String(EMAIL_VERIFICATION_TTL_HOURS);
  return {
    to: user.email,
    subject: 'אימות כתובת האימייל שלך',
    text: [
      `שלום ${user.displayName},`,
      '',
      `כדי לאמת את כתובת האימייל שלך, יש לפתוח את הקישור הבא בתוך ${hours} שעות:`,
      url,
      '',
      'הקישור חד-פעמי ועובד רק כשמחוברים לחשבון שנרשם עם כתובת זו.',
      'אם לא נרשמת אצלנו, אפשר להתעלם מהודעה זו - החשבון לא יאומת בלעדיך.',
    ].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(user.displayName)},</p>`,
      `<p>כדי לאמת את כתובת האימייל שלך, יש ללחוץ על הקישור הבא בתוך ${hours} שעות:</p>`,
      `<p><a href="${escapeHtml(url)}">אימות כתובת האימייל</a></p>`,
      '<p>הקישור חד-פעמי ועובד רק כשמחוברים לחשבון שנרשם עם כתובת זו.</p>',
      '<p>אם לא נרשמת אצלנו, אפשר להתעלם מהודעה זו - החשבון לא יאומת בלעדיך.</p>',
      '</div>',
    ].join('\n'),
  };
};

export const createEmailVerificationService = ({
  env,
  logger,
  mailer,
}: EmailVerificationDependencies): EmailVerificationService => {
  const audit = createAuditService(logger);

  /** Always our own web app - never a host taken from the request. */
  const verificationUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/verify-email?token=${encodeURIComponent(token)}`;

  const send = async (user: PublicUser, meta: RequestMeta): Promise<void> => {
    const token = randomBytes(32).toString('base64url');

    // Only the newest link works: a stale one in an older email must die now.
    await EmailVerificationTokenModel.deleteMany({ userId: user.id });
    await EmailVerificationTokenModel.create({
      userId: user.id,
      tokenHash: sha256Hex(token),
      email: user.email,
      expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000),
    });

    await mailer.send(verificationEmail(user, verificationUrl(token)));

    audit.record({
      action: 'auth.email_verification_sent',
      actorUserId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  };

  return {
    send,

    async resend(user, meta) {
      if (user.emailVerified) throw new EmailAlreadyVerifiedError();

      const latest = await EmailVerificationTokenModel.findOne({ userId: user.id })
        .sort({ createdAt: -1 })
        .select('createdAt');
      const issuedAt: unknown = latest?.createdAt;
      if (
        issuedAt instanceof Date &&
        issuedAt.getTime() > Date.now() - RESEND_COOLDOWN_SECONDS * 1000
      ) {
        audit.record({
          action: 'auth.email_verification_sent',
          outcome: 'failure',
          actorUserId: user.id,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'cooldown' },
        });
        throw new VerificationCooldownError();
      }

      await send(user, meta);
    },

    async verify(user, token, meta) {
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
    },

    async correctEmail(current, input, meta) {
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
    },
  };
};
