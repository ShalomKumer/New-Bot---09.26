import { isDuplicateKeyOn } from '../../../../platform/db/mongo-errors.js';
import { isHeldForUndo } from '../../../account/email-change/email-change-undo-token.model.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { UserModel } from '../../../users/user.model.js';
import { releaseUnverifiedAddress } from '../../address-claim/release-address.js';
import type { RequestMeta, SessionIssuer, UserLike } from '../../auth.types.js';
import { GoogleSignInError, type GoogleSignInFailure } from '../google-auth.errors.js';
import type { GoogleSignInResult } from '../google-auth.types.js';
import type { GoogleProfile } from '../google-client.js';
import { displayNameFor } from '../google-display-name.js';
import type { GrantFor } from './grant-for.js';

export interface SignInDependencies {
  readonly audit: AuditService;
  readonly sessions: SessionIssuer;
  /** Offers a brand-new account a password (`grant-for.ts`). */
  readonly grantFor: GrantFor;
}

/**
 * Turns a verified Google identity into one of ours.
 *
 * Identity is the Google subject id, never the email. Email is only used to
 * decide whether a password account should be LINKED - and linking happens
 * solely when that account's email is already verified on our side. Otherwise
 * an attacker who pre-registered with the victim's address and their own
 * password would end up sharing the victim's account.
 *
 * `retryOnRace` lets the lookups run once more when another callback of the same person raced this one.
 */
export const createSignIn = ({ audit, sessions, grantFor }: SignInDependencies) => {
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

  return signIn;
};
