import type { Logger } from '../../../platform/logger.js';
import { isDuplicateKeyError } from '../../../platform/db/mongo-errors.js';
import { createAuditService } from '../../audit/audit.service.js';
import { UserModel } from '../../users/user.model.js';
import type { RequestMeta, SessionIssuer, SignInOutcome } from '../auth.service.js';
import type { GoogleProfile } from './google-client.js';

export type GoogleSignInFailure =
  /** Google itself does not vouch for this email. */
  | 'email_unverified'
  /** An account with this email exists but cannot be linked automatically. */
  | 'link_required'
  | 'account_suspended';

export class GoogleSignInError extends Error {
  readonly reason: GoogleSignInFailure;

  constructor(reason: GoogleSignInFailure) {
    super(`Google sign-in refused: ${reason}`);
    this.name = 'GoogleSignInError';
    this.reason = reason;
  }
}

export interface GoogleAuthService {
  /** Google is the first factor only: an account with two-factor on still owes its code. */
  signIn(profile: GoogleProfile, meta: RequestMeta): Promise<SignInOutcome>;
}

const DISPLAY_NAME_MIN = 2;
const DISPLAY_NAME_MAX = 80;

/** Google's name if usable, else the email's local part, else a neutral placeholder. */
export const displayNameFor = (profile: GoogleProfile): string => {
  const candidates = [profile.name ?? '', profile.email.split('@')[0] ?? ''];
  for (const candidate of candidates) {
    const trimmed = candidate.trim().slice(0, DISPLAY_NAME_MAX).trim();
    if (trimmed.length >= DISPLAY_NAME_MIN) return trimmed;
  }
  return 'User';
};

/**
 * Turns a verified Google identity into one of ours.
 *
 * Identity is the Google subject id, never the email. Email is only used to
 * decide whether a password account should be LINKED - and linking happens
 * solely when that account's email is already verified on our side. Otherwise
 * an attacker who pre-registered with the victim's address and their own
 * password would end up sharing the victim's account.
 */
export const createGoogleAuthService = ({
  logger,
  sessions,
}: {
  logger: Logger;
  sessions: SessionIssuer;
}): GoogleAuthService => {
  const audit = createAuditService(logger);

  const refuse = (reason: GoogleSignInFailure, meta: RequestMeta, actorUserId?: string): never => {
    audit.record({
      action: 'auth.google_login',
      outcome: 'failure',
      ...(actorUserId !== undefined ? { actorUserId } : {}),
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { reason },
    });
    throw new GoogleSignInError(reason);
  };

  const signIn = async (
    profile: GoogleProfile,
    meta: RequestMeta,
    retryOnRace: boolean,
  ): Promise<SignInOutcome> => {
    if (!profile.emailVerified) {
      return refuse('email_unverified', meta);
    }

    const now = new Date();

    // 1. Returning Google user.
    const linked = await UserModel.findOne({ googleId: profile.subject });
    if (linked !== null) {
      if (linked.status !== 'active') {
        return refuse('account_suspended', meta, linked._id.toString());
      }
      // With two-factor on, signing in is not done: `lastLoginAt` is stamped when the code is.
      if (!linked.twoFactorEnabled) {
        await UserModel.updateOne({ _id: linked._id }, { $set: { lastLoginAt: now } });
      }
      audit.record({
        action: 'auth.google_login',
        actorUserId: linked._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return sessions.startSignIn(linked, meta);
    }

    // 2. An existing account with the same email: link only when safe.
    const existing = await UserModel.findOne({ email: profile.email });
    if (existing !== null) {
      if (existing.status !== 'active') {
        return refuse('account_suspended', meta, existing._id.toString());
      }
      if (!existing.emailVerified || typeof existing.googleId === 'string') {
        return refuse('link_required', meta, existing._id.toString());
      }
      // Atomic: only link if nobody linked a Google account in the meantime.
      const result = await UserModel.updateOne(
        { _id: existing._id, googleId: { $exists: false } },
        {
          $set: {
            googleId: profile.subject,
            ...(existing.twoFactorEnabled ? {} : { lastLoginAt: now }),
          },
        },
      );
      if (result.modifiedCount !== 1) {
        return refuse('link_required', meta, existing._id.toString());
      }
      audit.record({
        action: 'auth.google_linked',
        actorUserId: existing._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return sessions.startSignIn(existing, meta);
    }

    // 3. Brand-new user. Google vouched for the email, so it starts verified.
    try {
      const user = await UserModel.create({
        email: profile.email,
        displayName: displayNameFor(profile),
        googleId: profile.subject,
        emailVerified: true,
        lastLoginAt: now,
      });
      audit.record({
        action: 'auth.google_register',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return await sessions.startSignIn(user, meta);
    } catch (error) {
      // Two callbacks for the same person racing: the unique index wins the
      // race for us, and a second pass finds the account the other one made.
      if (isDuplicateKeyError(error) && retryOnRace) {
        return signIn(profile, meta, false);
      }
      throw error;
    }
  };

  return { signIn: (profile, meta) => signIn(profile, meta, true) };
};
