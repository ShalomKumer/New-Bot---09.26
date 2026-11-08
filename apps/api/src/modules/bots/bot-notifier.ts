import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { escapeHtml } from '../../platform/mail/escape-html.js';
import type { Mailer, OutgoingEmail } from '../../platform/mail/mailer.js';
import type { QueryFilter } from 'mongoose';
import { ConnectionModel, type Connection } from '../connections/connection.model.js';
import { UserModel } from '../users/user.model.js';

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
  readonly mailer: Mailer;
}

/** Whitespace (incl. newlines) collapsed: a name must never add a header line to a subject. */
const singleLine = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Said whenever a bot stops running: from then on the sub-account is the owner's to manage. */
const MANAGE_YOURSELF =
  'מעתה האתר לא יבצע עבורך כניסות ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.';

interface Recipient {
  readonly email: string;
  readonly displayName: string;
}

/** The mail to a user whose bot was paused because its strategy was switched off. */
const deactivatedEmail = (
  user: Recipient,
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
      'היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך עליה הופסק אוטומטית.',
      MANAGE_YOURSELF,
      '',
      'הבוט נשאר ברשימה שלך, ואפשר לראות אותו או למחוק אותו כאן:',
      botsUrl,
    ].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(user.displayName)},</p>`,
      `<p>האסטרטגיה <strong>${escapeHtml(name)}</strong> הושבתה על ידי מנהל האתר ואינה פעילה יותר.</p>`,
      '<p>היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך עליה הופסק אוטומטית.</p>',
      `<p><strong>${escapeHtml(MANAGE_YOURSELF)}</strong></p>`,
      `<p>הבוט נשאר ברשימה שלך: <a href="${escapeHtml(botsUrl)}">לצפייה בבוטים שלי</a></p>`,
      '</div>',
    ].join('\n'),
  };
};

/** The mail to a user whose bot was paused with its strategy, now that the strategy is back; only the user can turn the bot on again. */
const reactivatedEmail = (
  user: Recipient,
  strategyName: string,
  botsUrl: string,
): OutgoingEmail => {
  const name = singleLine(strategyName);
  return {
    to: user.email,
    subject: `האסטרטגיה "${name}" חזרה לפעילות`,
    text: [
      `שלום ${user.displayName},`,
      '',
      `האסטרטגיה "${name}" חזרה לפעילות.`,
      'הבוט שלך עליה נשאר כבוי, והאתר לא יפעיל אותו עד שתפעיל אותו בעצמך.',
      'כל עוד הוא כבוי, ניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.',
      '',
      'אפשר להפעיל אותו מחדש כאן:',
      botsUrl,
    ].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(user.displayName)},</p>`,
      `<p>האסטרטגיה <strong>${escapeHtml(name)}</strong> חזרה לפעילות.</p>`,
      '<p>הבוט שלך עליה נשאר כבוי, והאתר לא יפעיל אותו עד שתפעיל אותו בעצמך.</p>',
      '<p>כל עוד הוא כבוי, ניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.</p>',
      `<p><a href="${escapeHtml(botsUrl)}">להפעלת הבוט מחדש</a></p>`,
      '</div>',
    ].join('\n'),
  };
};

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
    build: (user: Recipient, name: string, url: string) => OutgoingEmail,
    what: string,
  ): Promise<void> => {
    try {
      const connections = await ConnectionModel.find(connectionFilter).select('userId');
      const userIds = [...new Set(connections.map((connection) => connection.userId.toString()))];
      if (userIds.length === 0) return;

      const users = await UserModel.find({ _id: { $in: userIds } }).select('email displayName');
      let failed = 0;
      let firstFailure = '';
      for (const user of users) {
        try {
          await mailer.send(build(user, strategy.name, botsUrl));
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
      mailUsersOf({ botId: strategy.id }, strategy, deactivatedEmail, 'strategy-deactivated'),

    /** Tells the users whose bot was paused with the strategy that it is back. */
    strategyReactivated: (strategy) =>
      mailUsersOf(
        { botId: strategy.id, pauseReason: 'strategy_deactivated' },
        strategy,
        reactivatedEmail,
        'strategy-reactivated',
      ),
  };
};
