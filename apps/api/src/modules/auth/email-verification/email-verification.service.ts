import { createHash, randomBytes } from 'node:crypto';
import type { Env } from '../../../platform/env.js';
import { AppError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import type { Mailer, OutgoingEmail } from '../../../platform/mail/mailer.js';
import { createAuditService } from '../../audit/audit.service.js';
import { UserModel } from '../../users/user.model.js';
import type { PublicUser, RequestMeta } from '../auth.service.js';
import { EmailVerificationTokenModel } from './email-verification-token.model.js';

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
}

export interface EmailVerificationDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: Mailer;
}

const hashToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex');

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** The display name is user input; it must not become markup inside the email. */
const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);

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
      tokenHash: hashToken(token),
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
      const stored = await EmailVerificationTokenModel.findOne({ tokenHash: hashToken(token) });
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

      await UserModel.updateOne(
        { _id: user.id, emailVerified: false },
        { $set: { emailVerified: true } },
      );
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
  };
};
