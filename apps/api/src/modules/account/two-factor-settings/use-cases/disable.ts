import { UnauthorizedError } from '../../../../platform/http/errors.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { proveCurrentPassword } from '../../../auth/password/current-password.js';
import { toPublicUser } from '../../../auth/public-user.js';
import type { RequestMeta, SessionIssuer } from '../../../auth/auth.types.js';
import { revokeAllSessions } from '../../../auth/session/sessions.js';
import {
  auditingRefusal,
  type TwoFactorService,
} from '../../../auth/two-factor/two-factor.service.js';
import { AccountChangedError } from '../../../users/user.errors.js';
import { UserModel } from '../../../users/user.model.js';
import type { DisableTwoFactorInput } from '../../account.schemas.js';
import { TwoFactorNotOnError } from '../two-factor-settings.errors.js';
import type { Recorder, TellTheOwner } from '../two-factor-settings.helpers.js';
import type { TwoFactorSettingsResult } from '../two-factor-settings.types.js';

export interface DisableDependencies {
  readonly audit: AuditService;
  readonly twoFactor: TwoFactorService;
  readonly sessions: SessionIssuer;
  readonly recorder: Recorder;
  readonly tellTheOwner: TellTheOwner;
}

/**
 * Turns two-factor off: the password AND a code, then the same end of every other session as turning it on, and a
 * fresh sign-in for this browser.
 */
export const createDisable =
  ({ audit, twoFactor, sessions, recorder, tellTheOwner }: DisableDependencies) =>
  async (
    userId: string,
    input: DisableTwoFactorInput,
    meta: RequestMeta,
  ): Promise<TwoFactorSettingsResult> => {
    const fail = recorder('account.two_factor_disable', userId, meta);

    const user = await UserModel.findById(userId).select('+passwordHash');
    if (user === null || user.status !== 'active') throw new UnauthorizedError();
    if (!user.twoFactorEnabled) {
      fail('not_on');
      throw new TwoFactorNotOnError();
    }
    // Both factors, as for anything that matters: the password first, then the code.
    await proveCurrentPassword(user, input.currentPassword, fail);
    await auditingRefusal(() => twoFactor.verifyCode(user._id, input.code), fail);

    const updated = await UserModel.findOneAndUpdate(
      { _id: user._id, status: 'active', twoFactorEnabled: true },
      {
        $set: { twoFactorEnabled: false, twoFactorFailedCount: 0 },
        $unset: {
          twoFactorSecret: 1,
          twoFactorPendingSecret: 1,
          twoFactorPendingUntil: 1,
          twoFactorLastStep: 1,
          twoFactorLockedUntil: 1,
          twoFactorBackupCodes: 1,
        },
        $inc: { sessionVersion: 1 },
      },
      { returnDocument: 'after' },
    );
    if (updated === null) {
      fail('changed_meanwhile');
      throw new AccountChangedError();
    }

    audit.record({
      action: 'account.two_factor_disable',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    tellTheOwner(user, userId, 'disabled');
    await revokeAllSessions(userId);
    const tokens = await sessions.issueSession(updated, meta);
    return { user: toPublicUser(updated), tokens };
  };
