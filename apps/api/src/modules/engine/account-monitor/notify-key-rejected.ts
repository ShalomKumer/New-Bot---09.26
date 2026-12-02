import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { BotModel, ConnectionModel, UserModel } from '../../../platform/db/models.js';
import type { KeyRejectedNotice } from '../execution/pause-for-rejected-key.js';
import { keyRejectedEmail } from './key-rejected-letter.js';

/**
 * Builds the notice that mails a bot's owner that the bot was stopped because the exchange refused its key (docs/engine.md, "The account
 * monitor"). One mail, to the owner alone, with the site's own address in its link - never a host taken from anywhere else. It NEVER rejects:
 * the pause is already written, and a mail that cannot go is logged by the kind of failure only (a provider's error can quote the address).
 * Until `feature/engine-durable-mail` the mail is fire-and-forget; the notice on the site is the reliable channel.
 */
export const createKeyRejectedNotice = ({
  logger,
  mailer,
  webAppUrl,
  now,
}: {
  logger: Logger;
  mailer: LetterMailer;
  webAppUrl: string;
  now: () => Date;
}): KeyRejectedNotice => {
  const botsUrl = `${webAppUrl.replace(/\/+$/, '')}/bots`;
  return async (connectionId) => {
    try {
      const bot = await ConnectionModel.findById(connectionId)
        .select('userId botId account.label')
        .lean();
      if (bot === null) return;
      const [user, strategy] = await Promise.all([
        UserModel.findOne({ _id: bot.userId, status: 'active' }).select('email displayName').lean(),
        BotModel.findById(bot.botId).select('name').lean(),
      ]);
      // An account that is closing or suspended is not written to; a strategy that is gone from the catalog has no name to say.
      if (user === null || strategy === null) return;
      await mailer.send(keyRejectedEmail(user, strategy.name, bot.account.label, botsUrl, now()));
    } catch (error) {
      logger.error(
        {
          connectionId: connectionId.toString(),
          error: error instanceof Error ? error.name : 'unknown',
        },
        'The mail about a bot stopped for its key could not be sent',
      );
    }
  };
};
