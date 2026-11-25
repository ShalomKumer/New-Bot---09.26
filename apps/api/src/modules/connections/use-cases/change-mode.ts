import { UnauthorizedError } from '../../../platform/http/errors.js';
import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../../auth/auth.types.js';
import { proveCurrentPassword } from '../../auth/password/current-password.js';
import {
  auditingRefusal,
  TwoFactorCodeRequiredError,
  type TwoFactorService,
} from '../../auth/two-factor/two-factor.service.js';
import { UserModel } from '../../users/user.model.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import {
  ModeChangeNotRecordedError,
  modeChangedConcurrently,
  modeUnchanged,
} from '../connection.errors.js';
import { viewOf } from '../connection.helpers.js';
import { ConnectionModel } from '../connection.model.js';
import type { AccountTagger } from '../connection.tag.js';
import type { ConnectionService } from '../connection.types.js';

export interface ChangeModeDependencies {
  readonly audit: AuditService;
  readonly twoFactor: TwoFactorService;
  readonly tagOf: AccountTagger;
}

/**
 * Changes how a bot trades.
 *
 * To `manual` is one press: nothing goes out without the owner afterwards. To `auto` the owner proves who they are again, in this order:
 * the code is asked for first when two-factor is on (nothing is counted for a request that lacks it), then the password is claimed on the
 * login lock BEFORE it is looked at, then the code is claimed on its own lock. A refusal is written to the log with its reason.
 *
 * The change is written to the security log BEFORE it is made, and awaited: a change that cannot be recorded is not made. The write is
 * conditioned on the mode that was read, so two presses at the same moment make one change. A waiting proposal of a bot that became
 * automatic is closed by the worker (`engine/proposals/reconcile-proposals.ts`), and the approval refuses it in the meantime.
 */
export const createChangeMode =
  ({ audit, twoFactor, tagOf }: ChangeModeDependencies): ConnectionService['changeMode'] =>
  async (id, input, userId, meta: RequestMeta) => {
    const entry = {
      actorUserId: userId,
      targetType: 'connection' as const,
      targetId: id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    };
    const fail = (reason: string, extra: Record<string, unknown> = {}): void =>
      audit.record({
        action: 'connection.mode_change',
        outcome: 'failure',
        ...entry,
        metadata: { reason, ...extra },
      });

    const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
    const from = current.mode ?? null;
    // Before any proof is counted: pressing the mode the bot is already in costs nothing.
    if (from === input.mode) throw modeUnchanged();

    if (input.mode === 'auto') {
      const user = await UserModel.findById(userId).select('+passwordHash');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      if (user.twoFactorEnabled && input.twoFactorCode === undefined) {
        fail('two_factor_code_required');
        throw new TwoFactorCodeRequiredError();
      }
      // The same lock as the login page: a stolen session is no faster at guessing than a stranger. A Google-only account has no
      // password to prove, so it is refused here (`NO_PASSWORD`): it adds one first.
      await proveCurrentPassword(user, input.currentPassword, fail);
      if (user.twoFactorEnabled && input.twoFactorCode !== undefined) {
        const code = input.twoFactorCode;
        await auditingRefusal(() => twoFactor.verifyCode(user._id, code), fail);
      }
    }

    try {
      await audit.recordStrict({
        action: 'connection.mode_change',
        ...entry,
        metadata: { from: from ?? 'none', to: input.mode },
      });
    } catch {
      throw new ModeChangeNotRecordedError();
    }

    const changed = await ConnectionModel.findOneAndUpdate(
      { _id: id, userId, mode: from },
      { $set: { mode: input.mode } },
      { returnDocument: 'after' },
    );
    if (changed === null) {
      fail('changed_meanwhile');
      throw modeChangedConcurrently();
    }
    return viewOf(changed, tagOf);
  };
