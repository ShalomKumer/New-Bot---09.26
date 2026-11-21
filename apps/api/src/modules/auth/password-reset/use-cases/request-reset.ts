import { randomUrlSafeToken, sha256Hex } from '../../../../platform/crypto/random-token.js';
import type { LetterMailer } from '../../../../platform/mail/letter/letter-mailer.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { UserModel } from '../../../users/user.model.js';
import type { AddressClaimService } from '../../address-claim/address-claim.service.js';
import { holderIsClaimable } from '../../address-claim/release-address.js';
import type { RequestMeta } from '../../auth.types.js';
import { googleOnlyEmail, resetEmail, type Recipient } from '../password-reset-emails.js';
import { PasswordResetTokenModel } from '../password-reset-token.model.js';
import {
  PASSWORD_RESET_TTL_MINUTES,
  RESET_REQUEST_COOLDOWN_SECONDS,
} from '../password-reset.constants.js';

export interface RequestPasswordResetDependencies {
  readonly audit: AuditService;
  readonly mailer: LetterMailer;
  /** Where an account that never verified its address is sent instead of a reset link. */
  readonly addressClaims: AddressClaimService;
  /** A link into our own web app; the host is never taken from the request. */
  readonly webUrl: (path: string) => string;
}

/**
 * Asks for a reset email. Every ending looks the same to the caller (an unknown address, a suspended account, the
 * cooldown, a sent mail); only the audit log tells them apart. The cooldown is one atomic claim on the account.
 */
export const createRequestPasswordReset =
  ({ audit, mailer, addressClaims, webUrl }: RequestPasswordResetDependencies) =>
  async (email: string, meta: RequestMeta): Promise<void> => {
    const skip = (reason: string, actorUserId?: string): void => {
      audit.record({
        action: 'auth.password_reset_requested',
        outcome: 'failure',
        ...(actorUserId !== undefined ? { actorUserId } : {}),
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason },
      });
    };

    const user = await UserModel.findOne({ email }).select('+passwordHash');
    if (user === null) return skip('unknown_email');
    const userId = user._id.toString();
    if (user.status !== 'active') return skip('suspended', userId);

    // An account that never verified its address is not one to hand to whoever reads the inbox: its name and
    // its consents are the registrant's, who may be a stranger. The inbox's owner is mailed the link that
    // replaces it with a fresh account instead (`address-claim`) - and there they choose their own password.
    if (await holderIsClaimable(user.email)) {
      await addressClaims.request(user.email, meta);
      audit.record({
        action: 'auth.password_reset_requested',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { kind: 'address_claim' },
      });
      return;
    }

    // One atomic claim is the cooldown: two requests at once cannot both pass it.
    const now = new Date();
    const claimed = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { passwordResetSentAt: null },
          {
            passwordResetSentAt: {
              $lte: new Date(now.getTime() - RESET_REQUEST_COOLDOWN_SECONDS * 1000),
            },
          },
        ],
      },
      { $set: { passwordResetSentAt: now } },
    );
    if (claimed === null) return skip('cooldown', userId);

    const recipient: Recipient = { email: user.email, displayName: user.displayName };

    if (typeof user.passwordHash !== 'string') {
      await mailer.send(googleOnlyEmail(recipient, webUrl('/login'), now));
      audit.record({
        action: 'auth.password_reset_requested',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { kind: 'google_only' },
      });
      return;
    }

    const token = randomUrlSafeToken(32);
    // Only the newest link works: a stale one in an older email must die now.
    await PasswordResetTokenModel.deleteMany({ userId: user._id });
    // One moment for the row and the mail, so the time the mail shows is the one the link dies at.
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);
    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash: sha256Hex(token),
      email: user.email,
      expiresAt,
    });

    await mailer.send(
      resetEmail(
        recipient,
        webUrl(`/reset-password#token=${encodeURIComponent(token)}`),
        expiresAt,
      ),
    );
    audit.record({
      action: 'auth.password_reset_requested',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { kind: 'link' },
    });
  };
