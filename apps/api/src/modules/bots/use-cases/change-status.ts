import { canTransitionBotStatus, type BotStatus, type ExchangeId } from '@app/shared';
import type { Logger } from '../../../platform/logger.js';
import { ConflictError } from '../../../platform/http/errors.js';
import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import type { AuditService } from '../../audit/audit.service.js';
import { pauseActiveConnectionsOfBot } from '../../connections/connection-pause.js';
import type { BotNotifier } from '../bot-notifier.js';
import { NOT_FOUND_MESSAGE } from '../bot.constants.js';
import { BotModel } from '../bot.model.js';
import type { BotService } from '../bot.types.js';
import type { CheckSymbol } from '../symbol-check/symbol-check.js';

export interface ChangeBotStatusDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
  readonly notifier: BotNotifier;
  readonly checkSymbol: CheckSymbol;
}

/**
 * Moves a strategy along the allowed status changes, the write conditioned on the status that was checked. Switching it
 * off (or back on) also pauses the users' bots - awaited, because it is part of the stop - and then tells the users
 * without waiting for the mail. This is where `bots` calls into `connections` (the two read each other's models on
 * purpose: `docs/restructure.md`).
 */
export const createChangeBotStatus =
  ({
    audit,
    logger,
    notifier,
    checkSymbol,
  }: ChangeBotStatusDependencies): BotService['changeStatus'] =>
  async (id, input, adminId, meta) => {
    const current = await findOneOrThrow(BotModel, id, {}, NOT_FOUND_MESSAGE);
    const from = current.status as BotStatus;
    if (!canTransitionBotStatus(from, input.status)) {
      throw new ConflictError(
        `A bot cannot move from "${from}" to "${input.status}"`,
        'INVALID_STATUS_TRANSITION',
      );
    }
    // Only on the way to active. Switching off is the emergency stop and never waits for, or depends on, the exchange.
    if (input.status === 'active') {
      await checkSymbol(current.symbol, current.supportedExchanges as ExchangeId[]);
    }

    // Condition the write on the status we just validated against, so a
    // concurrent change can never be silently overwritten - either this
    // update lands on the state we checked, or it lands on nothing and we
    // say so plainly instead of corrupting whatever the other request set.
    const bot = await BotModel.findOneAndUpdate(
      { _id: id, status: from },
      { $set: { status: input.status } },
      { returnDocument: 'after' },
    );
    if (bot === null) {
      throw new ConflictError(
        "This bot's status just changed - check it and try again",
        'STATUS_CHANGED_CONCURRENTLY',
      );
    }

    audit.record({
      action: 'bot.status_change',
      actorUserId: adminId,
      targetType: 'bot',
      targetId: bot._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { from, to: input.status },
    });

    const botId = bot._id.toString();
    const switchedOff = from === 'active' && input.status !== 'active';
    const switchedBackOn = from === 'paused' && input.status === 'active';

    // The users' bots stop WITH the strategy and do not come back with it: only their owner
    // can turn one on again. Done on the way back too, as a net for any bot a failed first
    // pass left `active` - so nothing is ever running right after a strategy restarts. This
    // is part of the stop, so it is awaited; if it fails the strategy is still off (nothing
    // trades on it), the error is loud, and the pass on the way back repairs it.
    if (switchedOff || switchedBackOn) {
      try {
        const stopped = await pauseActiveConnectionsOfBot(botId);
        if (stopped > 0) {
          audit.record({
            action: 'bot.connections_paused',
            actorUserId: adminId,
            targetType: 'bot',
            targetId: botId,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: {
              count: stopped,
              cause: switchedOff ? 'switched_off' : 'switched_back_on',
            },
          });
        }
      } catch (error) {
        logger.error({ err: error, botId }, 'Could not pause the bots of a switched strategy');
      }
    }

    // Then tell the users. Not awaited - the change is already saved, and a slow or broken
    // mailer must neither delay nor fail the admin's emergency stop.
    const notice = switchedOff
      ? notifier.strategyDeactivated({ id: botId, name: bot.name })
      : switchedBackOn
        ? notifier.strategyReactivated({ id: botId, name: bot.name })
        : null;
    notice?.catch((error: unknown) => {
      logger.error({ err: error, botId }, 'Strategy notice failed');
    });

    return bot;
  };
