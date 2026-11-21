import { randomBytes } from 'node:crypto';
import { sha256Hex } from '../../../../platform/crypto/random-token.js';
import type { LetterMailer } from '../../../../platform/mail/letter/letter-mailer.js';
import type { AuditService } from '../../../audit/audit.service.js';
import type { PublicUser, RequestMeta } from '../../auth.types.js';
import { verificationEmail } from '../email-verification-email.js';
import { EmailVerificationTokenModel } from '../email-verification-token.model.js';
import { EMAIL_VERIFICATION_TTL_HOURS } from '../email-verification.constants.js';

export interface SendVerificationDependencies {
  readonly audit: AuditService;
  readonly mailer: LetterMailer;
  /** A link into our own web app with the token in it. */
  readonly verificationUrl: (token: string) => string;
}

/**
 * Issues a fresh verification link (every older one stops working), stores only its hash, and emails it. Rejects when
 * the email cannot be sent; the caller decides what that means.
 */
export const createSendVerification =
  ({ audit, mailer, verificationUrl }: SendVerificationDependencies) =>
  async (user: PublicUser, meta: RequestMeta): Promise<void> => {
    const token = randomBytes(32).toString('base64url');

    // Only the newest link works: a stale one in an older email must die now.
    await EmailVerificationTokenModel.deleteMany({ userId: user.id });
    // One moment for the row and the mail, so the time the mail shows is the one the link dies at.
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000);
    await EmailVerificationTokenModel.create({
      userId: user.id,
      tokenHash: sha256Hex(token),
      email: user.email,
      expiresAt,
    });

    await mailer.send(verificationEmail(user, verificationUrl(token), expiresAt));

    audit.record({
      action: 'auth.email_verification_sent',
      actorUserId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  };
