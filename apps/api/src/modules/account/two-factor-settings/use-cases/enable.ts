import { UnauthorizedError } from '../../../../platform/http/errors.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { toPublicUser } from '../../../auth/public-user.js';
import type { RequestMeta, SessionIssuer } from '../../../auth/auth.types.js';
import { revokeAllSessions } from '../../../auth/session/sessions.js';
import {
  auditingRefusal,
  type TwoFactorService,
} from '../../../auth/two-factor/two-factor.service.js';
import { AccountChangedError } from '../../../users/user.errors.js';
import { UserModel } from '../../../users/user.model.js';
import type { EnableTwoFactorInput } from '../../account.schemas.js';
import {
  TwoFactorAlreadyOnError,
  TwoFactorSetupExpiredError,
} from '../two-factor-settings.errors.js';
import type { Recorder, TellTheOwner } from '../two-factor-settings.helpers.js';
import type { TwoFactorEnabledResult } from '../two-factor-settings.types.js';

export interface EnableDependencies {
  readonly audit: AuditService;
  readonly twoFactor: TwoFactorService;
  readonly sessions: SessionIssuer;
  readonly recorder: Recorder;
  readonly tellTheOwner: TellTheOwner;
}

/**
 * Turns two-factor on with the first code from the app. One write turns it on (the confirmed secret, the step the code
 * spent, the end of every session through the version, the hashed backup codes); then every session of the account
 * ends and this browser gets a fresh one. The backup codes are returned once.
 */
export const createEnable =
  ({ audit, twoFactor, sessions, recorder, tellTheOwner }: EnableDependencies) =>
  async (
    userId: string,
    input: EnableTwoFactorInput,
    meta: RequestMeta,
  ): Promise<TwoFactorEnabledResult> => {
    const fail = recorder('account.two_factor_enable', userId, meta);

    const user = await UserModel.findById(userId).select(
      '+twoFactorPendingSecret +twoFactorPendingUntil',
    );
    if (user === null || user.status !== 'active') throw new UnauthorizedError();
    if (user.twoFactorEnabled) {
      fail('already_on');
      throw new TwoFactorAlreadyOnError();
    }
    const pending = user.twoFactorPendingSecret;
    const until = user.twoFactorPendingUntil;
    if (!pending || !(until instanceof Date) || until.getTime() <= Date.now()) {
      fail('no_pending_setup');
      throw new TwoFactorSetupExpiredError();
    }

    const step = await auditingRefusal(
      () => twoFactor.checkSetupCode(user._id, twoFactor.open(user._id, pending), input.code),
      fail,
    );
    // Only for a code that was accepted: a refused one makes nothing.
    const backup = twoFactor.newBackupCodes(user._id);

    // One write turns it on: the secret that was confirmed (and only if it is still the pending
    // one), the step the code spent, the end of every session through the version.
    const updated = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        status: 'active',
        twoFactorEnabled: { $ne: true },
        'twoFactorPendingSecret.iv': pending.iv,
        'twoFactorPendingSecret.tag': pending.tag,
      },
      {
        $set: {
          twoFactorEnabled: true,
          twoFactorSecret: {
            v: pending.v,
            iv: pending.iv,
            ciphertext: pending.ciphertext,
            tag: pending.tag,
          },
          twoFactorLastStep: step,
          twoFactorFailedCount: 0,
          twoFactorBackupCodes: backup.hashes,
        },
        $unset: { twoFactorPendingSecret: 1, twoFactorPendingUntil: 1, twoFactorLockedUntil: 1 },
        $inc: { sessionVersion: 1 },
      },
      { returnDocument: 'after' },
    );
    if (updated === null) {
      fail('changed_meanwhile');
      throw new AccountChangedError();
    }

    audit.record({
      action: 'account.two_factor_enable',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    tellTheOwner(user, userId, 'enabled');
    await revokeAllSessions(userId);
    const tokens = await sessions.issueSession(updated, meta);
    return { user: toPublicUser(updated), tokens, backupCodes: backup.codes };
  };
