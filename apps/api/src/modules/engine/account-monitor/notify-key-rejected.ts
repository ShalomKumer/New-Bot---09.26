import type { Logger } from '../../../platform/logger.js';
import { ConnectionModel } from '../../../platform/db/models.js';
import { enqueueMail } from '../../mail-outbox/enqueue-mail.js';
import type { KeyRejectedNotice } from '../execution/pause-for-rejected-key.js';

/**
 * Builds the notice that tells a bot's owner that the bot was stopped because the exchange refused its key (docs/engine.md, "The account monitor"):
 * it puts the mail in the outbox (ADR-8), and the worker's outbox loop sends it with retries. The letter - the owner's address, the strategy and the
 * sub-account named - is built when it is sent, from what is true then, and it prints the moment of the stop. It NEVER rejects: the pause is already
 * written, and a mail that cannot be queued is logged by the kind of failure only.
 */
export const createKeyRejectedNotice = ({ logger }: { logger: Logger }): KeyRejectedNotice => {
  return async (connectionId, at) => {
    try {
      const bot = await ConnectionModel.findById(connectionId).select('userId').lean();
      // A bot that is gone has nobody to tell; whether its owner and its strategy still exist is looked at when the mail is sent.
      if (bot === null) return;
      await enqueueMail(
        { kind: 'key_rejected', userId: bot.userId, connectionId, occurredAt: at },
        { logger },
      );
    } catch (error) {
      logger.error(
        {
          connectionId: connectionId.toString(),
          error: error instanceof Error ? error.name : 'unknown',
        },
        'The mail about a bot stopped for its key could not be queued',
      );
    }
  };
};
