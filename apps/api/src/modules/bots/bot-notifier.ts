import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import type { LetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import type { Letter } from '../../platform/mail/letter/letter.types.js';
import type { QueryFilter } from 'mongoose';
import { ConnectionModel, type Connection } from '../connections/connection.model.js';
import { UserModel } from '../users/user.model.js';
import {
  strategyDeactivatedEmail,
  strategyReactivatedEmail,
  type StrategyRecipient,
} from './bot-notifier-emails.js';

export interface NotifiedStrategy {
  readonly id: string;
  readonly name: string;
}

export interface BotNotifier {
  /**
   * Tells every user who has a bot on this strategy that an admin switched it off, that
   * their bot was stopped, and that managing the sub-account is now theirs. Runs after the
   * change is already saved and NEVER rejects: the switch-off is the emergency stop, so a
   * mail outage must not be able to undo or fail it.
   */
  strategyDeactivated(strategy: NotifiedStrategy): Promise<void>;
  /**
   * Tells the users whose bot was stopped by an earlier switch-off that the strategy is
   * back, and that their bot stays off until they turn it on themselves. Never rejects.
   */
  strategyReactivated(strategy: NotifiedStrategy): Promise<void>;
}

export interface BotNotifierDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
}

/** Builds the notifier that mails the users of a strategy when it is switched off or back on. One mail per user, and a failure is logged, never thrown. */
export const createBotNotifier = ({
  env,
  logger,
  mailer,
}: BotNotifierDependencies): BotNotifier => {
  /** Always our own web app - never a host taken from a request. */
  const botsUrl = `${env.WEB_APP_URL.replace(/\/+$/, '')}/bots`;

  /** One email per user, each addressed to that user alone; never rejects. */
  const mailUsersOf = async (
    connectionFilter: QueryFilter<Connection>,
    strategy: NotifiedStrategy,
    build: (user: StrategyRecipient, name: string, url: string, at: Date) => Letter,
    what: string,
  ): Promise<void> => {
    try {
      // The moment of the change, the same in every mail of it.
      const at = new Date();
      const connections = await ConnectionModel.find(connectionFilter).select('userId');
      const userIds = [...new Set(connections.map((connection) => connection.userId.toString()))];
      if (userIds.length === 0) return;

      const users = await UserModel.find({ _id: { $in: userIds } }).select('email displayName');
      let failed = 0;
      let firstFailure = '';
      for (const user of users) {
        try {
          await mailer.send(build(user, strategy.name, botsUrl, at));
        } catch (error) {
          failed += 1;
          // Only the kind of failure: a provider error can quote the address.
          if (firstFailure === '') firstFailure = error instanceof Error ? error.name : 'unknown';
        }
      }

      if (failed > 0) {
        logger.error(
          { botId: strategy.id, failed, total: users.length, reason: firstFailure },
          `Some ${what} emails could not be sent`,
        );
      }
    } catch (error) {
      logger.error({ err: error, botId: strategy.id }, `Could not send the ${what} emails`);
    }
  };

  return {
    /** Tells the users who run a bot on the strategy that it was switched off. */
    strategyDeactivated: (strategy) =>
      mailUsersOf(
        { botId: strategy.id },
        strategy,
        strategyDeactivatedEmail,
        'strategy-deactivated',
      ),

    /** Tells the users whose bot was paused with the strategy that it is back. */
    strategyReactivated: (strategy) =>
      mailUsersOf(
        { botId: strategy.id, pauseReason: 'strategy_deactivated' },
        strategy,
        strategyReactivatedEmail,
        'strategy-reactivated',
      ),
  };
};
