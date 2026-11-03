import { UnauthorizedError } from '../../../platform/http/errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import { UserModel } from '../../users/user.model.js';
import { AccountSuspendedError, RefreshTokenReusedError } from '../auth.errors.js';
import type { RequestMeta, UserLike } from '../auth.types.js';
import type { IssuedTokens } from '../session/cookies.js';
import { RefreshSessionModel } from '../session/refresh-session.model.js';
import { signInIsWithinLimit } from '../session/session-lifetime.js';
import { hashRefreshToken } from '../session/tokens.js';

export interface RefreshDependencies {
  readonly audit: AuditService;
  readonly issueTokens: (
    user: UserLike,
    familyId: string,
    meta: RequestMeta,
    signedInAt: Date,
    now?: Date,
  ) => Promise<IssuedTokens>;
}

/**
 * Renews a sign-in: the presented refresh token is checked (known, not rotated before, not revoked, within the 7-day
 * and 30-day limits, for the account's current `sessionVersion`), a new token is issued in the same family, and the
 * presented one is retired atomically. A token presented a second time ends the whole family.
 */
export const createRefresh =
  ({ audit, issueTokens }: RefreshDependencies) =>
  async (refreshToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens> => {
    if (refreshToken === undefined || refreshToken.length === 0) {
      throw new UnauthorizedError();
    }

    const presentedHash = hashRefreshToken(refreshToken);
    const session = await RefreshSessionModel.findOne({ tokenHash: presentedHash });
    if (session === null) {
      throw new UnauthorizedError();
    }

    const now = new Date();

    if (session.replacedByHash) {
      // This token was already rotated and is being presented again: a replay
      // of a stolen copy. Kill every session in the family.
      await RefreshSessionModel.updateMany(
        { familyId: session.familyId, revokedAt: { $exists: false } },
        { $set: { revokedAt: now } },
      );
      audit.record({
        action: 'auth.refresh_reuse_detected',
        outcome: 'failure',
        actorUserId: session.userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { familyId: session.familyId },
      });
      throw new RefreshTokenReusedError();
    }

    if (session.revokedAt) {
      // Revoked without rotation (logout, or collateral from a family kill).
      // Not a theft signal - just a dead session.
      throw new UnauthorizedError();
    }

    if (session.expiresAt <= now) {
      throw new UnauthorizedError();
    }
    // 30 days from the sign-in, however much it was used. `expiresAt` already says so for a row made since;
    // this also refuses one made before the limit existed (no `signedInAt`).
    if (!signInIsWithinLimit(session.signedInAt, now)) {
      throw new UnauthorizedError();
    }

    const user = await UserModel.findById(session.userId);
    if (user === null) {
      throw new UnauthorizedError();
    }
    // This sign-in started before a password reset moved the version: it is over, whatever its row says.
    if (session.sessionVersion !== user.sessionVersion) {
      throw new UnauthorizedError();
    }
    if (user.status !== 'active') {
      throw new AccountSuspendedError();
    }

    const tokens = await issueTokens(user, session.familyId, meta, session.signedInAt);

    // Retire the presented token atomically. If another request rotated it
    // first, `updated` is null - treat that exactly like a replay.
    const updated = await RefreshSessionModel.findOneAndUpdate(
      { _id: session._id, revokedAt: { $exists: false } },
      { $set: { revokedAt: now, replacedByHash: hashRefreshToken(tokens.refreshToken) } },
    );
    if (updated === null) {
      await RefreshSessionModel.updateMany(
        { familyId: session.familyId, revokedAt: { $exists: false } },
        { $set: { revokedAt: now } },
      );
      throw new RefreshTokenReusedError();
    }

    return tokens;
  };
