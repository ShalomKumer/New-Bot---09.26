import type { AuditService } from '../../../audit/audit.service.js';
import type { PublicUser, RequestMeta } from '../../auth.types.js';
import { EmailVerificationTokenModel } from '../email-verification-token.model.js';
import {
  EmailAlreadyVerifiedError,
  VerificationCooldownError,
} from '../email-verification.errors.js';
import { RESEND_COOLDOWN_SECONDS } from '../email-verification.constants.js';

export interface ResendVerificationDependencies {
  readonly audit: AuditService;
  /** The use case that issues the link and mails it (`send.ts`). */
  readonly send: (user: PublicUser, meta: RequestMeta) => Promise<void>;
}

/** `send` for a user who asked again: refuses a verified account and enforces the cooldown. */
export const createResendVerification =
  ({ audit, send }: ResendVerificationDependencies) =>
  async (user: PublicUser, meta: RequestMeta): Promise<void> => {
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
  };
