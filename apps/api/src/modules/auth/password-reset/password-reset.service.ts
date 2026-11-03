import type { Env } from '../../../platform/env.js';
import { randomUrlSafeToken, sha256Hex } from '../../../platform/crypto/random-token.js';
import { AppError, ValidationError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { Mailer, OutgoingEmail } from '../../../platform/mail/mailer.js';
import { createAuditService } from '../../audit/audit.service.js';
import { UserModel } from '../../users/user.model.js';
import type { RequestMeta } from '../auth.service.js';
import { hashPassword, passwordContainsEmail } from '../password/password.js';
import type { AddressClaimService } from '../address-claim/address-claim.service.js';
import { holderIsClaimable } from '../address-claim/release-address.js';
import {
  createTwoFactorService,
  auditingRefusal,
  TwoFactorCodeRequiredError,
} from '../two-factor/two-factor.service.js';
import { passwordChangedEmail } from '../password/password-changed-email.js';
import { revokeAllSessions } from '../session/sessions.js';
import { PasswordResetTokenModel } from './password-reset-token.model.js';

/** Short on purpose: unlike a verification link, this one can take over an account. */
export const PASSWORD_RESET_TTL_MINUTES = 60;
/** Minimum gap between two reset emails to the same account. */
export const RESET_REQUEST_COOLDOWN_SECONDS = 60;

/**
 * One error for every kind of bad link - unknown, expired, already used, issued for another
 * address, or for an account that can no longer sign in. Telling them apart would let a caller
 * probe which tokens exist.
 */
export class InvalidResetTokenError extends AppError {
  constructor() {
    super('This reset link is invalid, expired, or already used', 400, 'INVALID_RESET_TOKEN');
  }
}

export interface PasswordResetService {
  /**
   * Asks for a reset email. It never says whether the address has an account, and neither does
   * anything about how it ends: an unknown address, a suspended account, a request inside the
   * cooldown and a sent email all resolve the same way (the audit log tells them apart).
   * The caller answers the client BEFORE awaiting this, so even the time it takes is no oracle.
   */
  request(email: string, meta: RequestMeta): Promise<void>;
  /**
   * Redeems a link and sets the new password. Every session of the account ends with it - refresh
   * sessions are revoked and the session version moves, so access tokens already out are dead too.
   * It does not sign anyone in. An account with two-factor on also needs its code, asked for before
   * the link is spent (a refused attempt costs the person nothing) - the link alone is a mailbox, and
   * a mailbox is what two-factor is meant not to be enough.
   */
  reset(
    token: string,
    password: string,
    twoFactorCode: string | undefined,
    meta: RequestMeta,
  ): Promise<void>;
}

export interface PasswordResetDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: Mailer;
  /** Where an account that never verified its address is sent instead of a reset link. */
  readonly addressClaims: AddressClaimService;
}

interface Recipient {
  readonly email: string;
  readonly displayName: string;
}

const resetEmail = (to: Recipient, url: string): OutgoingEmail => {
  const minutes = String(PASSWORD_RESET_TTL_MINUTES);
  return {
    to: to.email,
    subject: 'איפוס הסיסמה שלך',
    text: [
      `שלום ${to.displayName},`,
      '',
      `קיבלנו בקשה לאפס את הסיסמה של החשבון שלך. כדי לבחור סיסמה חדשה, יש לפתוח את הקישור הבא בתוך ${minutes} דקות:`,
      url,
      '',
      'הקישור חד-פעמי. אחרי שהסיסמה תשתנה, כל ההתחברויות הקיימות לחשבון ינותקו.',
      'אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מהודעה זו - הסיסמה הנוכחית ממשיכה לעבוד.',
    ].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(to.displayName)},</p>`,
      `<p>קיבלנו בקשה לאפס את הסיסמה של החשבון שלך. כדי לבחור סיסמה חדשה, יש ללחוץ על הקישור הבא בתוך ${minutes} דקות:</p>`,
      `<p><a href="${escapeHtml(url)}">איפוס הסיסמה</a></p>`,
      '<p>הקישור חד-פעמי. אחרי שהסיסמה תשתנה, כל ההתחברויות הקיימות לחשבון ינותקו.</p>',
      '<p>אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מהודעה זו - הסיסמה הנוכחית ממשיכה לעבוד.</p>',
      '</div>',
    ].join('\n'),
  };
};

/** For an account that signs in with Google only: there is no password to reset, so no link. */
const googleOnlyEmail = (to: Recipient, loginUrl: string): OutgoingEmail => ({
  to: to.email,
  subject: 'כניסה לחשבון שלך',
  text: [
    `שלום ${to.displayName},`,
    '',
    'ביקשו לאפס את הסיסמה של החשבון שלך, אבל החשבון הזה נכנס עם Google ואין לו סיסמה.',
    `כדי להיכנס, יש ללחוץ על "המשך עם Google" בדף הכניסה: ${loginUrl}`,
    '',
    'אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - לא השתנה דבר בחשבון.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    `<p>שלום ${escapeHtml(to.displayName)},</p>`,
    '<p>ביקשו לאפס את הסיסמה של החשבון שלך, אבל החשבון הזה נכנס עם Google ואין לו סיסמה.</p>',
    `<p>כדי להיכנס, יש ללחוץ על &quot;המשך עם Google&quot; <a href="${escapeHtml(loginUrl)}">בדף הכניסה</a>.</p>`,
    '<p>אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - לא השתנה דבר בחשבון.</p>',
    '</div>',
  ].join('\n'),
});

export const createPasswordResetService = ({
  env,
  logger,
  mailer,
  addressClaims,
}: PasswordResetDependencies): PasswordResetService => {
  const audit = createAuditService(logger);
  const twoFactor = createTwoFactorService({ env, logger, mailer });

  /** Always our own web app - never a host taken from the request. */
  const webUrl = (path: string): string => `${env.WEB_APP_URL.replace(/\/+$/, '')}${path}`;

  return {
    async request(email, meta) {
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
        await mailer.send(googleOnlyEmail(recipient, webUrl('/login')));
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
      await PasswordResetTokenModel.create({
        userId: user._id,
        tokenHash: sha256Hex(token),
        email: user.email,
        expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
      });

      await mailer.send(
        resetEmail(recipient, webUrl(`/reset-password#token=${encodeURIComponent(token)}`)),
      );
      audit.record({
        action: 'auth.password_reset_requested',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { kind: 'link' },
      });
    },

    async reset(token, password, twoFactorCode, meta) {
      const fail = (reason: string, actorUserId?: string): never => {
        audit.record({
          action: 'auth.password_reset',
          outcome: 'failure',
          ...(actorUserId !== undefined ? { actorUserId } : {}),
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
        throw new InvalidResetTokenError();
      };

      const now = new Date();
      const stored = await PasswordResetTokenModel.findOne({ tokenHash: sha256Hex(token) });
      if (stored === null) return fail('unknown');
      const userId = stored.userId.toString();
      if (stored.usedAt instanceof Date) return fail('used', userId);
      if (stored.expiresAt.getTime() <= now.getTime()) return fail('expired', userId);

      const user = await UserModel.findById(stored.userId);
      if (user === null) return fail('unknown_user', userId);
      if (user.status !== 'active') return fail('suspended', userId);
      if (stored.email !== user.email) return fail('email_changed', userId);

      // Checked before the link is spent, so a refused password costs the user nothing.
      if (passwordContainsEmail(password, user.email)) {
        throw new ValidationError([
          { path: 'password', message: 'must not contain your email address' },
        ]);
      }

      // The second factor, after the cheap checks and before the link is spent. The link holder is at
      // least the mailbox owner, so these answers are specific - they say what to do next.
      if (user.twoFactorEnabled) {
        if (twoFactorCode === undefined) {
          audit.record({
            action: 'auth.password_reset',
            outcome: 'failure',
            actorUserId: userId,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason: 'two_factor_code_required' },
          });
          throw new TwoFactorCodeRequiredError();
        }
        await auditingRefusal(
          () => twoFactor.verifyCode(user._id, twoFactorCode),
          (reason) =>
            audit.record({
              action: 'auth.password_reset',
              outcome: 'failure',
              actorUserId: userId,
              ip: meta.ip,
              userAgent: meta.userAgent,
              metadata: { reason },
            }),
        );
      }
      const passwordHash = await hashPassword(password);

      // Atomic: two concurrent redemptions of one link cannot both succeed.
      const consumed = await PasswordResetTokenModel.findOneAndUpdate(
        { _id: stored._id, usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
      );
      if (consumed === null) return fail('used', userId);

      // The password and the session version move in ONE write: from here on, no access token
      // minted before this moment passes `requireAuth`, and no refresh session that started before it
      // passes `refresh` (each carries the version it started under). The sweep below also revokes the
      // rows; `refresh` creates the new session before it retires the old one, so a refresh racing
      // this either fails or leaves a session the sweep revokes. The filter repeats the checks made
      // before the hash: the account may have been suspended, or its address changed, meanwhile.
      const written = await UserModel.updateOne(
        { _id: user._id, status: 'active', email: stored.email },
        {
          $set: { passwordHash, emailVerified: true, failedLoginCount: 0 },
          $unset: { lockedUntil: 1 },
          $inc: { sessionVersion: 1 },
        },
      );
      if (written.matchedCount === 0) return fail('changed_meanwhile', userId);
      await revokeAllSessions(user._id, now);
      await PasswordResetTokenModel.deleteMany({ userId: user._id });

      audit.record({
        action: 'auth.password_reset',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      // The password is already changed: a mail outage - or a mailer that hangs, or one that throws
      // before it even returns a promise - must neither hold the answer nor turn it into a failure.
      void Promise.resolve()
        .then(() =>
          mailer.send(passwordChangedEmail({ email: user.email, displayName: user.displayName })),
        )
        .catch((error: unknown) => {
          logger.error({ err: error, userId }, 'Failed to send the password-changed email');
        });
    },
  };
};
