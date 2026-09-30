import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { escapeHtml } from '../../platform/mail/escape-html.js';
import type { Mailer, OutgoingEmail } from '../../platform/mail/mailer.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { UserModel } from '../users/user.model.js';

export interface DeactivatedStrategy {
  readonly id: string;
  readonly name: string;
}

export interface BotNotifier {
  /**
   * Tells every user who has a bot on this strategy that an admin switched it
   * off and that it no longer acts on buy/sell signals. Runs after the status
   * change is already saved and NEVER rejects: the switch-off is the emergency
   * stop, so a mail outage must not be able to undo or fail it.
   */
  strategyDeactivated(strategy: DeactivatedStrategy): Promise<void>;
}

export interface BotNotifierDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: Mailer;
}

/** Whitespace (incl. newlines) collapsed: a name must never add a header line to a subject. */
const singleLine = (value: string): string => value.replace(/\s+/g, ' ').trim();

const deactivatedEmail = (
  user: { readonly email: string; readonly displayName: string },
  strategyName: string,
  botsUrl: string,
): OutgoingEmail => {
  const name = singleLine(strategyName);
  return {
    to: user.email,
    subject: `האסטרטגיה "${name}" הושבתה על ידי מנהל`,
    text: [
      `שלום ${user.displayName},`,
      '',
      `האסטרטגיה "${name}" הושבתה על ידי מנהל האתר ואינה פעילה יותר.`,
      'היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך על האסטרטגיה הזו לא סוחר.',
      '',
      'הבוט נשאר ברשימה שלך, ואפשר לראות אותו או למחוק אותו כאן:',
      botsUrl,
    ].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(user.displayName)},</p>`,
      `<p>האסטרטגיה <strong>${escapeHtml(name)}</strong> הושבתה על ידי מנהל האתר ואינה פעילה יותר.</p>`,
      '<p>היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך על האסטרטגיה הזו לא סוחר.</p>',
      `<p>הבוט נשאר ברשימה שלך: <a href="${escapeHtml(botsUrl)}">לצפייה בבוטים שלי</a></p>`,
      '</div>',
    ].join('\n'),
  };
};

export const createBotNotifier = ({
  env,
  logger,
  mailer,
}: BotNotifierDependencies): BotNotifier => {
  /** Always our own web app - never a host taken from a request. */
  const botsUrl = `${env.WEB_APP_URL.replace(/\/+$/, '')}/bots`;

  return {
    async strategyDeactivated(strategy) {
      try {
        const connections = await ConnectionModel.find({ botId: strategy.id }).select('userId');
        const userIds = [...new Set(connections.map((connection) => connection.userId.toString()))];
        if (userIds.length === 0) return;

        // One email per user, each addressed to that user alone: nobody sees
        // anybody else's address, and one bad address cannot block the rest.
        const users = await UserModel.find({ _id: { $in: userIds } }).select('email displayName');
        let failed = 0;
        let firstFailure = '';
        for (const user of users) {
          try {
            await mailer.send(deactivatedEmail(user, strategy.name, botsUrl));
          } catch (error) {
            failed += 1;
            // Only the kind of failure: a provider error can quote the address.
            if (firstFailure === '') firstFailure = error instanceof Error ? error.name : 'unknown';
          }
        }

        if (failed > 0) {
          logger.error(
            { botId: strategy.id, failed, total: users.length, reason: firstFailure },
            'Some strategy-deactivated emails could not be sent',
          );
        }
      } catch (error) {
        logger.error(
          { err: error, botId: strategy.id },
          'Could not notify users that a strategy was deactivated',
        );
      }
    },
  };
};
