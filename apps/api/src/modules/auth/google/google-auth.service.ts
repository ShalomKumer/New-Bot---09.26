import type { Types } from 'mongoose';
import type { Logger } from '../../../platform/logger.js';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import { createAuditService } from '../../audit/audit.service.js';
import { releaseUnverifiedAddress } from '../address-claim/release-address.js';
import { isHeldForUndo } from '../../account/email-change/email-change-undo-token.model.js';
import { UserModel } from '../../users/user.model.js';
import { createAddPasswordGrant } from '../add-password/grant.js';
import type { RequestMeta, SessionIssuer, SignInOutcome, UserLike } from '../auth.service.js';
import type { GoogleProfile } from './google-client.js';

export type GoogleSignInFailure =
  /** Google itself does not vouch for this email. */
  | 'email_unverified'
  /** An account with this email exists but cannot be linked automatically. */
  | 'link_required'
  | 'account_suspended'
  /** A round trip to add a password, made with a Google account that is not the one linked. */
  | 'wrong_account'
  /** A round trip to add a password, for an account that already has one. */
  | 'password_already_set'
  /** A brand-new account for an address that was just taken off another account (its owner may still undo that). */
  | 'address_held';

export class GoogleSignInError extends Error {
  readonly reason: GoogleSignInFailure;

  constructor(reason: GoogleSignInFailure) {
    super(`Google sign-in refused: ${reason}`);
    this.name = 'GoogleSignInError';
    this.reason = reason;
  }
}

export interface GoogleSignInResult {
  readonly outcome: SignInOutcome;
  /**
   * Set for a brand-new account only: it signs in with Google alone, so the site offers it a
   * password right away, and Google was proven a moment ago. The token goes in the grant cookie.
   */
  readonly addPasswordGrant?: string;
}

export interface GoogleAuthService {
  /** Google is the first factor only: an account with two-factor on still owes its code. */
  signIn(profile: GoogleProfile, meta: RequestMeta): Promise<GoogleSignInResult>;
  /**
   * A signed-in account without a password has just proven Google again, on purpose, to be allowed
   * to add one. Returns the grant token - and starts NO session: the account is already signed in,
   * and this only says that this browser holds the Google account the account belongs to.
   */
  proveForPassword(profile: GoogleProfile, userId: string, meta: RequestMeta): Promise<string>;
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
  ): Promise<GoogleSignInResult> => {
    if (!profile.emailVerified) {
      return refuse('email_unverified', meta);
    }

    const now = new Date();
    // Another callback of the same person raced us and won: the lookups run once more, never twice.
    const secondPass = () => signIn(profile, meta, false);

    /** An account that already carries this Google account's `sub`: it is the person's own. */
    const signInLinked = async (user: UserLike): Promise<GoogleSignInResult> => {
      if (user.status !== 'active') {
        return refuse('account_suspended', meta, user._id.toString());
      }
      // With two-factor on, signing in is not done: `lastLoginAt` is stamped when the code is.
      if (!user.twoFactorEnabled) {
        await UserModel.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
      }
      audit.record({
        action: 'auth.google_login',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { outcome: await sessions.startSignIn(user, meta) };
    };

    /**
     * 3. A brand-new user. Google vouched for the email, so it starts verified. Not for an address that
     * was just taken off an account: its owner may be about to undo that change, and is the person
     * most likely to try "continue with Google" with it.
     * (The undo link is written BEFORE the address leaves its account, so an address that no account has
     * is already held here.)
     */
    const createGoogleAccount = async (): Promise<GoogleSignInResult> => {
      if (await isHeldForUndo(profile.email)) return refuse('address_held', meta);
      let user;
      try {
        user = await UserModel.create({
          email: profile.email,
          displayName: displayNameFor(profile),
          googleId: profile.subject,
          emailVerified: true,
          lastLoginAt: now,
        });
      } catch (error) {
        // Two callbacks racing: the unique index wins the race for us, and a second pass finds the
        // account the other one made (or refuses, if a different Google account made it).
        const taken = isDuplicateKeyOn(error, 'googleId') || isDuplicateKeyOn(error, 'email');
        if (taken && retryOnRace) return secondPass();
        throw error;
      }
      audit.record({
        action: 'auth.google_register',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      const outcome = await sessions.startSignIn(user, meta);
      return { outcome, ...(await grantFor(user, meta)) };
    };

    // 1. Returning Google user.
    const linked = await UserModel.findOne({ googleId: profile.subject });
    if (linked !== null) return signInLinked(linked);

    // 2. An existing account with the same email: link only when safe.
    const existing = await UserModel.findOne({ email: profile.email });
    if (existing !== null) {
      if (existing.status !== 'active') {
        return refuse('account_suspended', meta, existing._id.toString());
      }
      // Step 1 found no account with this Google id, yet this one has it: another callback of the
      // same person made or linked it between the two lookups.
      if (existing.googleId === profile.subject) return signInLinked(existing);
      if (!existing.emailVerified && typeof existing.googleId !== 'string') {
        // Never verified, and Google has just vouched for the inbox: the person who controls it beats the one
        // who typed it first (a typo, or a stranger). The holder is erased - it holds nothing, the product is
        // closed to an unverified address - and the address is free for the brand-new account below. Nothing of
        // the holder is inherited: no password, no name. (An admin, a suspended account and one being erased
        // are not taken, `releaseUnverifiedAddress`: they stay `link_required`.)
        const released = await releaseUnverifiedAddress(profile.email);
        if (released.kind === 'blocked') {
          if (retryOnRace) return secondPass();
          return refuse('link_required', meta, existing._id.toString());
        }
        if (released.kind === 'released') {
          audit.record({
            action: 'account.address_released',
            actorUserId: released.releasedUserId,
            ip: meta.ip,
            userAgent: meta.userAgent,
          });
        }
        return createGoogleAccount();
      }
      if (typeof existing.googleId === 'string') {
        return refuse('link_required', meta, existing._id.toString());
      }
      // Atomic, and only on the account as it was read above: still at this address, verified and
      // active, no Google account linked meanwhile, and no change that ends sessions (two-factor on or
      // off, a password or email change, its undo) since - the read decides between a session and a code.
      const result = await UserModel.updateOne(
        {
          _id: existing._id,
          googleId: { $exists: false },
          email: profile.email,
          emailVerified: true,
          status: 'active',
          sessionVersion: existing.sessionVersion,
        },
        {
          $set: {
            googleId: profile.subject,
            ...(existing.twoFactorEnabled ? {} : { lastLoginAt: now }),
          },
        },
      );
      if (result.modifiedCount !== 1) {
        // Nothing matched: someone linked it first, or it changed or is gone. The second pass reads it
        // again: it signs in if the link was made to this Google account, refuses if it was made to
        // another one or the account no longer qualifies, and treats the person as new if no account
        // has the address any more.
        if (retryOnRace) return secondPass();
        return refuse('link_required', meta, existing._id.toString());
      }
      audit.record({
        action: 'auth.google_linked',
        actorUserId: existing._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { outcome: await sessions.startSignIn(existing, meta) };
    }

    // 3. A brand-new user.
    return createGoogleAccount();
  };

  /**
   * The offer of a password is a convenience, not part of signing in: if the grant cannot be stored
   * the person is still signed in and lands on the home page, and the account page offers the same.
   */
  const grantFor = async (
    user: { readonly _id: Types.ObjectId; readonly sessionVersion: number },
    meta: RequestMeta,
  ): Promise<{ addPasswordGrant?: string }> => {
    try {
      const addPasswordGrant = await createAddPasswordGrant(user);
      audit.record({
        action: 'auth.add_password_grant',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { via: 'registration' },
      });
      return { addPasswordGrant };
    } catch (error) {
      logger.error({ err: error, userId: user._id.toString() }, 'Failed to store the grant');
      return {};
    }
  };

  const proveForPassword = async (
    profile: GoogleProfile,
    userId: string,
    meta: RequestMeta,
  ): Promise<string> => {
    const refuseGrant = (reason: GoogleSignInFailure): never => {
      audit.record({
        action: 'auth.add_password_grant',
        outcome: 'failure',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason },
      });
      throw new GoogleSignInError(reason);
    };

    if (!profile.emailVerified) return refuseGrant('email_unverified');

    const user = await UserModel.findById(userId).select('+passwordHash');
    if (user === null) return refuseGrant('wrong_account');
    if (user.status !== 'active') return refuseGrant('account_suspended');
    // The Google account in front of us must be the one this account was made with (or linked to).
    if (user.googleId !== profile.subject) return refuseGrant('wrong_account');
    if (typeof user.passwordHash === 'string') return refuseGrant('password_already_set');

    const token = await createAddPasswordGrant(user);
    audit.record({
      action: 'auth.add_password_grant',
      actorUserId: user._id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { via: 'google_again' },
    });
    return token;
  };

  return {
    signIn: (profile, meta) => signIn(profile, meta, true),
    proveForPassword,
  };
};
