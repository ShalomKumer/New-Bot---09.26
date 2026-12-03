import { Types, type QueryFilter } from 'mongoose';
import type { Logger } from '../../platform/logger.js';
import { ConnectionModel, type Connection } from '../connections/connection.model.js';
import { enqueueMails } from '../mail-outbox/enqueue-mail.js';
import type { MailRequest } from '../mail-outbox/outbox-kinds.js';

export interface NotifiedStrategy {
  readonly id: string;
  readonly name: string;
}

export interface BotNotifier {
  /**
   * Tells every user who has a bot on this strategy that an admin switched it off, that
   * their bot was stopped, and that managing the sub-account is now theirs. Runs after the
   * change is already saved and NEVER rejects: the switch-off is the emergency stop, so a
   * mail outage must not be able to undo or fail it. It only puts the mails in the outbox
   * (docs/engine.md, ADR-8); the worker sends them, with retries.
   */
  strategyDeactivated(strategy: NotifiedStrategy): Promise<void>;
  /**
   * Tells the users whose bot was stopped by an earlier switch-off that the strategy is
   * back, and that their bot stays off until they turn it on themselves. Never rejects.
   */
  strategyReactivated(strategy: NotifiedStrategy): Promise<void>;
}

export interface BotNotifierDependencies {
  readonly logger: Logger;
}

/**
 * Builds the notifier that queues a mail for every user of a strategy when it is switched off or back on. One mail per user: the letter - the
 * address, the link to the bots page - is built when it is sent, so nothing of a person is stored here, only the strategy's name as the owner saw
 * it. A failure is logged, never thrown.
 */
export const createBotNotifier = ({ logger }: BotNotifierDependencies): BotNotifier => {
  /** One queued mail per user of the matching bots; never rejects. */
  const queueForUsersOf = async (
    connectionFilter: QueryFilter<Connection>,
    strategy: NotifiedStrategy,
    kind: 'strategy_deactivated' | 'strategy_reactivated',
    what: string,
  ): Promise<void> => {
    try {
      // The moment of the change, the same in every mail of it.
      const at = new Date();
      const connections = await ConnectionModel.find(connectionFilter).select('userId').lean();
      const userIds = [...new Set(connections.map((connection) => connection.userId.toString()))];
      if (userIds.length === 0) return;

      const strategyId = new Types.ObjectId(strategy.id);
      const requests = userIds.map((userId): MailRequest => ({
        kind,
        userId: new Types.ObjectId(userId),
        strategyId,
        strategyName: strategy.name,
        occurredAt: at,
      }));
      await enqueueMails(requests, { logger });
    } catch (error) {
      logger.error(
        { botId: strategy.id, error: error instanceof Error ? error.name : 'unknown' },
        `Could not queue the ${what} emails`,
      );
    }
  };

  return {
    /** Tells the users who run a bot on the strategy that it was switched off. */
    strategyDeactivated: (strategy) =>
      queueForUsersOf(
        { botId: strategy.id },
        strategy,
        'strategy_deactivated',
        'strategy-deactivated',
      ),

    /** Tells the users whose bot was paused with the strategy that it is back. */
    strategyReactivated: (strategy) =>
      queueForUsersOf(
        { botId: strategy.id, pauseReason: 'strategy_deactivated' },
        strategy,
        'strategy_reactivated',
        'strategy-reactivated',
      ),
  };
};
