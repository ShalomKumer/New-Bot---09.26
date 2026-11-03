import { UnauthorizedError } from '../../../../platform/http/errors.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { proveCurrentPassword } from '../../../auth/password/current-password.js';
import type { RequestMeta } from '../../../auth/auth.types.js';
import {
  auditingRefusal,
  type TwoFactorService,
} from '../../../auth/two-factor/two-factor.service.js';
import { AccountChangedError } from '../../../users/user.errors.js';
import { UserModel } from '../../../users/user.model.js';
import type { RegenerateBackupCodesInput } from '../../account.schemas.js';
import { TwoFactorNotOnError } from '../two-factor-settings.errors.js';
import type { Recorder, TellTheOwner } from '../two-factor-settings.helpers.js';
import type { BackupCodesResult } from '../two-factor-settings.types.js';

export interface RegenerateBackupCodesDependencies {
  readonly audit: AuditService;
  readonly twoFactor: TwoFactorService;
  readonly recorder: Recorder;
  readonly tellTheOwner: TellTheOwner;
}

/**
 * A new set of ten backup codes, replacing the old set at once. Both factors are asked, like turning it off; sessions
 * are not ended; the owner is emailed.
 */
export const createRegenerateBackupCodes =
  ({ audit, twoFactor, recorder, tellTheOwner }: RegenerateBackupCodesDependencies) =>
  async (
    userId: string,
    input: RegenerateBackupCodesInput,
    meta: RequestMeta,
  ): Promise<BackupCodesResult> => {
    const fail = recorder('account.two_factor_backup_codes', userId, meta);

    const user = await UserModel.findById(userId).select('+passwordHash');
    if (user === null || user.status !== 'active') throw new UnauthorizedError();
    if (!user.twoFactorEnabled) {
      fail('not_on');
      throw new TwoFactorNotOnError();
    }
    await proveCurrentPassword(user, input.currentPassword, fail);
    // Spending a backup code to ask for a new set is fine: the whole old set goes either way.
    await auditingRefusal(() => twoFactor.verifyCode(user._id, input.code), fail);

    const backup = twoFactor.newBackupCodes(user._id);
    const written = await UserModel.updateOne(
      { _id: user._id, status: 'active', twoFactorEnabled: true },
      { $set: { twoFactorBackupCodes: backup.hashes } },
    );
    if (written.matchedCount === 0) {
      fail('changed_meanwhile');
      throw new AccountChangedError();
    }

    audit.record({
      action: 'account.two_factor_backup_codes',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    tellTheOwner(user, userId, 'codes');
    return { backupCodes: backup.codes };
  };
