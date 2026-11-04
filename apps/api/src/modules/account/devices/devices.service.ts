import { ConflictError, UnauthorizedError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import { createAuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../../auth/auth.service.js';
import { RefreshSessionModel } from '../../auth/session/refresh-session.model.js';
import { oldestLiveSignIn } from '../../auth/session/session-lifetime.js';
import { findLiveRefreshSession, type LiveRefreshSession } from '../../auth/session/sessions.js';
import { UserModel } from '../../users/user.model.js';
import { describeDevice } from './device-label.js';

/** The newest sign-ins listed. More than this cannot be told apart by a person; "sign out all others" reaches the rest. */
const MAX_DEVICES = 100;

/** The browser that asked to end ITS OWN sign-in this way: that is "sign out", which also clears its cookies. */
export class CurrentDeviceError extends ConflictError {
  constructor() {
    super('This is the device you are signed in on. Sign out instead', 'CURRENT_DEVICE');
  }
}

export interface DeviceSummary {
  /** The sign-in's family: stable while its token rotates. Not a credential - ending one needs a whole sign-in. */
  readonly id: string;
  /** The sign-in the request itself came with. */
  readonly current: boolean;
  readonly browser: string | null;
  readonly os: string | null;
  readonly ip: string | null;
  /** When the browser last renewed its sign-in: within minutes while it is open, since it renews every 15. */
  readonly lastActiveAt: Date;
}

export interface DevicesService {
  /**
   * The sign-ins of this account that are still alive, this browser's first, then the newest. The caller
   * must present a live refresh token of THIS account: the list shows where else the account is in use.
   */
  list(userId: string, refreshToken: string | undefined): Promise<readonly DeviceSummary[]>;
  /**
   * Ends one other sign-in of this account. Ending one that is already over - or that is not this
   * account's - answers the same as ending a live one: nothing tells the caller which ids exist.
   */
  end(
    userId: string,
    refreshToken: string | undefined,
    deviceId: string,
    meta: RequestMeta,
  ): Promise<void>;
}

type SignInProof =
  | Extract<LiveRefreshSession, { live: true }>
  | {
      readonly live: false;
      readonly reason: 'no_refresh_token' | 'refresh_token_not_live' | 'changed_meanwhile';
    };

/**
 * A whole sign-in that is still this account's CURRENT one: a live refresh token of this account (the access
 * cookie alone is a 15-minute pass), whose row started under the account's present `sessionVersion` - one from
 * before a password change or a sign-out is over, whatever its row says (`refresh` refuses it the same way) - on
 * an account that is still active. `findLiveRefreshSession` alone does not look at the version.
 */
const proveCurrentSignIn = async (
  userId: string,
  refreshToken: string | undefined,
): Promise<SignInProof> => {
  const proof = await findLiveRefreshSession(userId, refreshToken);
  if (!proof.live) return proof;
  const user = await UserModel.findOne({
    _id: userId,
    status: 'active',
    sessionVersion: proof.session.sessionVersion,
  }).select('_id');
  return user === null ? { live: false, reason: 'changed_meanwhile' } : proof;
};

/** Builds the service that lists the devices signed in and ends them, one by one or all the others at once. */
export const createDevicesService = ({ logger }: { logger: Logger }): DevicesService => {
  const audit = createAuditService(logger);

  return {
    async list(userId, refreshToken) {
      const proof = await proveCurrentSignIn(userId, refreshToken);
      if (!proof.live) throw new UnauthorizedError();

      const now = new Date();
      const rows = await RefreshSessionModel.find({
        userId,
        sessionVersion: proof.session.sessionVersion,
        revokedAt: { $exists: false },
        replacedByHash: { $exists: false },
        expiresAt: { $gt: now },
        signedInAt: { $gt: oldestLiveSignIn(now) },
      })
        .select('familyId ip userAgent createdAt')
        .sort({ createdAt: -1 })
        .limit(MAX_DEVICES)
        .lean();

      // A token being renewed has two live rows for a moment (the new one is written before the old is
      // retired): one device, listed once, by its newest row. This browser comes from the proof, so it is
      // there whatever the cap cut.
      const seen = new Set<string>([proof.session.familyId]);
      const summarise = (
        row: { familyId: string; ip?: string | null; userAgent?: string | null; createdAt?: Date },
        current: boolean,
      ): DeviceSummary => ({
        id: row.familyId,
        current,
        ...describeDevice(row.userAgent),
        ip: typeof row.ip === 'string' && row.ip.length > 0 ? row.ip.replace(/^::ffff:/, '') : null,
        lastActiveAt: row.createdAt ?? new Date(0),
      });

      const devices: DeviceSummary[] = [summarise(proof.session, true)];
      for (const row of rows) {
        if (seen.has(row.familyId)) continue;
        seen.add(row.familyId);
        devices.push(summarise(row, false));
      }
      return devices;
    },

    async end(userId, refreshToken, deviceId, meta) {
      const refuse = (reason: string): never => {
        audit.record({
          action: 'account.end_device',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
        throw new UnauthorizedError();
      };

      const proof = await proveCurrentSignIn(userId, refreshToken);
      if (!proof.live) return refuse(proof.reason);

      if (deviceId === proof.session.familyId) throw new CurrentDeviceError();

      // Every row of the family, and only this account's: the filter is what keeps one person from ending
      // another's sign-in with an id they came across. A renewal in flight cannot slip through - it finds its
      // own token revoked when it retires it, and treats that as a replay, which ends the family.
      const ended = await RefreshSessionModel.updateMany(
        { userId, familyId: deviceId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
      );

      if (ended.modifiedCount > 0) {
        audit.record({
          action: 'account.end_device',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { familyId: deviceId },
        });
      }
    },
  };
};
