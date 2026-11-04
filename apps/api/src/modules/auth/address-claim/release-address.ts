// The two imports from `account/` below are the one edge from `auth/` back into it, on purpose: the claim erases an
// unverified holder with the same code a deletion uses, and reads the same undo hold (see `address-availability.ts`).
import type { Types } from 'mongoose';
import { ConflictError } from '../../../platform/http/errors.js';
import { UserModel } from '../../users/user.model.js';
import { eraseAccountData } from '../../account/delete-account/account-erasure.js';
import { isHeldForUndo } from '../../account/email-change/email-change-undo-token.model.js';
import { ConnectionModel } from '../../connections/connection.model.js';

/**
 * What may be taken off an account to give its address to whoever proves the inbox: an account that is
 * active, an ordinary user's, never verified, and not signed in with Google. Each clause is one thing a
 * stranger must not be able to take: a verified address belongs to its owner, an admin or a suspended
 * account is the operator's to deal with, a Google account proved its inbox to Google, and a `closing`
 * one is already being erased.
 */
const CLAIMABLE = {
  status: 'active',
  role: 'user',
  emailVerified: false,
  googleId: { $exists: false },
} as const;

/**
 * Thrown by a registration for an address that an unverified account holds, and caught by the route, which
 * mails the claim link instead. It IS the ordinary "taken" answer, so a caller that does not know about
 * the claim - or a test that calls the service directly - sees `EMAIL_TAKEN` as before.
 */
export class AddressClaimableError extends ConflictError {
  constructor() {
    super('An account with this email already exists', 'EMAIL_TAKEN');
  }
}

/** True when an account holds this address and the proof of the inbox beats it (see `CLAIMABLE`). */
export const holderIsClaimable = async (email: string): Promise<boolean> =>
  (await UserModel.exists({ email, ...CLAIMABLE })) !== null;

/**
 * - `free`: no account holds the address (it was released, or its holder moved away).
 * - `released`: an unverified account held it; it was claimed and erased, the address is free now.
 * - `blocked`: someone else properly holds it - a verified account, an admin, a suspended or closing
 *   one - or its owner's undo link still holds it. The caller refuses.
 */
export type ReleaseOutcome =
  | { readonly kind: 'free' }
  | { readonly kind: 'released'; readonly releasedUserId: Types.ObjectId }
  | { readonly kind: 'blocked' };

/**
 * Frees an address for the person who proved the inbox. The account that held it was never verified, so it
 * holds nothing the person could lose: product routes need a verified address. It goes the way a deleted
 * account goes (`eraseAccountData`: one atomic claim - `closing`, sessions ended - and only then the
 * erasure from the map of personal data), except that no `ClosedAccount` row is written: the fingerprint
 * of an address connects a claim to the consents and the log, and here the address was never the
 * holder's. The consents and the log stay, like any deleted account's.
 *
 * The claim matches the account as it was read - same address, still unverified - so a verification
 * that lands first wins, and the answer is `blocked`. A run that is cut off after the claim leaves a
 * `closing` account: the next redemption of the link finishes it (below), or `admin:finish-deletions` does.
 */
export const releaseUnverifiedAddress = async (email: string): Promise<ReleaseOutcome> => {
  if (await isHeldForUndo(email)) return { kind: 'blocked' };

  const holder = await UserModel.findOne({ email });
  if (holder === null) return { kind: 'free' };

  // A backstop, not a path that exists: the product is closed to an unverified address, so such an account has
  // no bot. If one ever did, erasing it would delete a bot and its exchange key without closing a position -
  // that is a person's to decide (an operator's), never a stranger's by claiming an address.
  if ((await ConnectionModel.exists({ userId: holder._id })) !== null) return { kind: 'blocked' };

  // A release that was cut off after its claim left the holder `closing`. Such an account can only be ours: the
  // product is closed to an unverified address, so nobody could have asked to delete it themselves - and a
  // verified account being deleted is never this (`emailVerified`). Finish what was started instead of leaving the
  // address stuck until an operator runs `admin:finish-deletions`: the person holds the proof of the inbox.
  if (
    holder.status === 'closing' &&
    !holder.emailVerified &&
    holder.role === 'user' &&
    typeof holder.googleId !== 'string'
  ) {
    await eraseAccountData(holder._id);
    return { kind: 'released', releasedUserId: holder._id };
  }

  const claimed = await UserModel.findOneAndUpdate(
    { _id: holder._id, email, sessionVersion: holder.sessionVersion, ...CLAIMABLE },
    { $set: { status: 'closing' }, $inc: { sessionVersion: 1 } },
  );
  if (claimed === null) return { kind: 'blocked' };

  await eraseAccountData(holder._id);
  return { kind: 'released', releasedUserId: holder._id };
};
