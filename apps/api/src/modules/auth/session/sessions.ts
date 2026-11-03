import type { HydratedDocument, Types } from 'mongoose';
import { RefreshSessionModel, type RefreshSession } from './refresh-session.model.js';
import { oldestLiveSignIn, signInIsWithinLimit } from './session-lifetime.js';
import { hashRefreshToken } from './tokens.js';

/**
 * Ends every refresh session of the account that is still live. A password reset and a password
 * change both do it (beside moving `sessionVersion`, which is what kills the access tokens already
 * out); when a new session is wanted it is issued AFTER this, never before, or it would be swept too.
 */
export const revokeAllSessions = async (
  userId: Types.ObjectId | string,
  now: Date = new Date(),
): Promise<void> => {
  await RefreshSessionModel.updateMany(
    { userId, revokedAt: { $exists: false } },
    { $set: { revokedAt: now } },
  );
};

/**
 * Ends the WHOLE sign-in a refresh token belongs to - every row of its family, whichever of its tokens was
 * presented, because the token may already be rotated away (another tab renewed a moment before). A family is
 * one browser's sign-in; the other devices of the account are other families. Says whose sign-in ended, or
 * `null` when there was nothing live to end (no token, an unknown one, already revoked, or past its 7 days),
 * so the caller records one event and not two, and none for a sign-in that was already over.
 */
export const endSignInOf = async (
  refreshToken: string | undefined,
  now: Date = new Date(),
): Promise<{ readonly userId: Types.ObjectId } | null> => {
  if (refreshToken === undefined || refreshToken.length === 0) return null;
  const session = await RefreshSessionModel.findOne({ tokenHash: hashRefreshToken(refreshToken) });
  if (session === null) return null;
  // A row past its `expiresAt` is over without anybody revoking it (the database deletes it up to 30 days later);
  // ending it again would be recorded as an event that did not happen.
  const ended = await RefreshSessionModel.updateMany(
    { familyId: session.familyId, revokedAt: { $exists: false }, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
  );
  return ended.modifiedCount > 0 ? { userId: session.userId } : null;
};

export type LiveRefreshSession =
  | { readonly live: true; readonly session: HydratedDocument<RefreshSession> }
  | { readonly live: false; readonly reason: 'no_refresh_token' | 'refresh_token_not_live' };

/**
 * Proof of a whole sign-in: a refresh token that belongs to THIS account and is still good (not
 * revoked, not already rotated, not expired). The access cookie got a caller past `requireAuth`, but on
 * its own it is a 15-minute pass; every action that mints a 30-day session, or reaches the other
 * sessions of the account, asks for this as well. The refresh cookie is only sent to `/api/auth`, which
 * is why those routes live there.
 */
export const findLiveRefreshSession = async (
  userId: Types.ObjectId | string,
  refreshToken: string | undefined,
): Promise<LiveRefreshSession> => {
  if (refreshToken === undefined || refreshToken.length === 0) {
    return { live: false, reason: 'no_refresh_token' };
  }
  const session = await RefreshSessionModel.findOne({
    tokenHash: hashRefreshToken(refreshToken),
    userId,
  });
  const now = new Date();
  if (
    session === null ||
    session.revokedAt ||
    session.replacedByHash ||
    session.expiresAt <= now ||
    !signInIsWithinLimit(session.signedInAt, now)
  ) {
    return { live: false, reason: 'refresh_token_not_live' };
  }
  return { live: true, session };
};

/**
 * Is the sign-in an access token was minted for still alive: some row of its family that is not revoked
 * (the one a refresh rotated to, once the earlier ones were retired), not expired and not past the 30-day limit
 * of the sign-in (`session-lifetime.ts`). A sign-out, an ended
 * device, a reset and the kill of a family whose token was replayed all revoke every live row of it, so
 * this is what makes them take effect on the very next request instead of when the token runs out.
 */
export const isSignInLive = async (
  userId: Types.ObjectId | string,
  familyId: string,
): Promise<boolean> => {
  const now = new Date();
  return (
    (await RefreshSessionModel.exists({
      userId,
      familyId,
      revokedAt: { $exists: false },
      expiresAt: { $gt: now },
      signedInAt: { $gt: oldestLiveSignIn(now) },
    })) !== null
  );
};
