import {
  canTransitionConnectionStatus,
  type ConnectionStatus,
  type ExchangeNetwork,
} from '@app/shared';
import { ConflictError } from '../../../platform/http/errors.js';
import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import type { AuditService } from '../../audit/audit.service.js';
import { BotModel } from '../../bots/bot.model.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import { BotNotActiveError, ExchangeAccountNotUsableError } from '../connection.errors.js';
import { viewOf } from '../connection.helpers.js';
import { ConnectionModel } from '../connection.model.js';
import type { AccountTagger } from '../connection.tag.js';
import type { ConnectionService } from '../connection.types.js';
import type { RealMoneyAccess } from '../network/real-money-access.js';

export interface ChangeStatusDependencies {
  readonly audit: AuditService;
  /** The doors of the real exchange: turning a bot of the real market on is its owner's. */
  readonly realMoney: RealMoneyAccess;
  readonly tagOf: AccountTagger;
}

/**
 * Pauses or turns the bot on. Turning it on is held to the rules of starting one (an active strategy, a usable account),
 * and the write is conditioned on what was just checked and checked again after it, so a concurrent change never wins.
 */
export const createChangeStatus =
  ({ audit, realMoney, tagOf }: ChangeStatusDependencies): ConnectionService['changeStatus'] =>
  async (id, input, userId, meta) => {
    const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
    const from = current.status as ConnectionStatus;
    if (!canTransitionConnectionStatus(from, input.status)) {
      throw new ConflictError(
        `A connection cannot move from "${from}" to "${input.status}"`,
        'INVALID_STATUS_TRANSITION',
      );
    }

    // Turning a bot ON is held to the same rules as starting one: its strategy must be
    // active (an admin may have switched it off - only the owner turns a bot back on, and
    // only once the strategy is back) and its account must be usable. Turning one OFF is
    // always allowed.
    const turningOn = input.status === 'active';
    if (turningOn) {
      // A bot of the real market is turned on only while the site has the real exchange open AND its owner's two-factor is on (stopping it is
      // always allowed). The proof was given when the key was; two-factor is asked again here because the worker asks it before every send, and a
      // bot turned on that could never send would only look alive.
      await realMoney.assertOpenWithTwoFactor({
        network: current.account.network as ExchangeNetwork,
        userId,
        refuse: (reason) =>
          audit.record({
            action: 'connection.status_change',
            outcome: 'failure',
            actorUserId: userId,
            targetType: 'connection',
            targetId: id,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason, to: input.status, network: current.account.network },
          }),
      });
      const bot = await BotModel.findById(current.botId).select('status');
      if (bot === null || bot.status !== 'active') throw new BotNotActiveError();
      if (!current.account.isUsable) throw new ExchangeAccountNotUsableError();
    }

    // Condition the write on what was just validated, so a concurrent change (the system
    // disabling it, or marking its account unusable) can't be silently overwritten.
    // The owner acting clears any "the system paused this" reason.
    const connection = await ConnectionModel.findOneAndUpdate(
      { _id: id, userId, status: from, ...(turningOn ? { 'account.isUsable': true } : {}) },
      { $set: { status: input.status }, $unset: { pauseReason: 1 } },
      { returnDocument: 'after' },
    );
    if (connection === null) {
      // Nothing matched: either the status moved, or - turning on - the account stopped being
      // usable between the check and the write. Say which, instead of a vague "changed".
      if (turningOn) {
        const now = await ConnectionModel.exists({
          _id: id,
          userId,
          status: from,
          'account.isUsable': false,
        });
        if (now !== null) throw new ExchangeAccountNotUsableError();
      }
      throw new ConflictError(
        "This connection's status just changed - check it and try again",
        'STATUS_CHANGED_CONCURRENTLY',
      );
    }

    // Write-then-verify. The check above and this write are not one atomic step, so an admin
    // switching the strategy off in between would have its pause pass miss this (then still
    // paused) connection and leave a bot ON under an off strategy. Re-reading after the write
    // closes both orders: if the strategy is still active the admin's pass has not run yet and
    // will catch this connection; if it is not, put the bot straight back.
    if (turningOn) {
      const strategyStillActive = await BotModel.exists({ _id: current.botId, status: 'active' });
      if (strategyStillActive === null) {
        await ConnectionModel.updateOne(
          { _id: id, userId, status: 'active' },
          { $set: { status: 'paused', pauseReason: 'strategy_deactivated' } },
        );
        throw new BotNotActiveError();
      }
    }

    audit.record({
      action: 'connection.status_change',
      actorUserId: userId,
      targetType: 'connection',
      targetId: connection._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { from, to: input.status },
    });

    return viewOf(connection, tagOf);
  };
