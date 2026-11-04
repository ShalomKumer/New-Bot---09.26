import { UnauthorizedError } from '../../../../platform/http/errors.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { proveCurrentPassword } from '../../../auth/password/current-password.js';
import type { RequestMeta } from '../../../auth/auth.types.js';
import { generateTotpSecret, otpauthUrl } from '../../../auth/two-factor/totp.js';
import type { TwoFactorService } from '../../../auth/two-factor/two-factor.service.js';
import { AccountChangedError } from '../../../users/user.errors.js';
import { UserModel } from '../../../users/user.model.js';
import type { StartTwoFactorSetupInput } from '../../account.schemas.js';
import { TWO_FACTOR_ISSUER, SETUP_TTL_MINUTES } from '../two-factor-settings.constants.js';
import { TwoFactorAlreadyOnError } from '../two-factor-settings.errors.js';
import type { Recorder, TellTheOwner } from '../two-factor-settings.helpers.js';
import type { TwoFactorSetup } from '../two-factor-settings.types.js';

export interface SetupDependencies {
  readonly audit: AuditService;
  readonly twoFactor: TwoFactorService;
  readonly recorder: Recorder;
  readonly tellTheOwner: TellTheOwner;
}

/**
 * Starts turning two-factor on: the current password is proved, a secret is made and kept PENDING (sealed, with an
 * expiry), and the owner is told at once. Nothing is on until `enable`.
 */
export const createSetup =
  ({ audit, twoFactor, recorder, tellTheOwner }: SetupDependencies) =>
  async (
    userId: string,
    input: StartTwoFactorSetupInput,
    meta: RequestMeta,
  ): Promise<TwoFactorSetup> => {
    const fail = recorder('account.two_factor_setup', userId, meta);

    const user = await UserModel.findById(userId).select('+passwordHash');
    if (user === null || user.status !== 'active') throw new UnauthorizedError();
    if (user.twoFactorEnabled) {
      fail('already_on');
      throw new TwoFactorAlreadyOnError();
    }
    await proveCurrentPassword(user, input.currentPassword, fail);

    const secret = generateTotpSecret();
    const written = await UserModel.updateOne(
      // `$ne: true`, not `false`: an account written before the flag existed has no such field, and
      // the default is only applied when it is read.
      { _id: user._id, status: 'active', twoFactorEnabled: { $ne: true } },
      {
        $set: {
          twoFactorPendingSecret: twoFactor.seal(user._id, secret),
          twoFactorPendingUntil: new Date(Date.now() + SETUP_TTL_MINUTES * 60 * 1000),
        },
      },
    );
    if (written.matchedCount === 0) {
      fail('changed_meanwhile');
      throw new AccountChangedError();
    }

    audit.record({
      action: 'account.two_factor_setup',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    // Anyone with the password can get this far, and until the owner enrols the account is first come,
    // first served: the owner hears the moment a setup starts, not only when it is finished.
    tellTheOwner(user, userId, 'setup');
    return {
      secret,
      otpauthUrl: otpauthUrl({
        secretBase32: secret,
        account: user.email,
        issuer: TWO_FACTOR_ISSUER,
      }),
    };
  };
