import type { Connection } from '../../api/botsClient.js';

/**
 * What a bot is doing as the person sees it - exactly one of five. It is what the pill of a row says and what the counts of the home page
 * and the bots page are made of, so the two pages cannot disagree about a bot.
 */
export type BotState = 'running' | 'off' | 'strategy-off' | 'no-link' | 'disabled';

/** The strategy behind the bot was switched off by an admin, or is gone from the catalog: the bot trades nothing. */
export const isStrategyOff = (connection: Connection): boolean =>
  connection.bot === null || connection.bot.status !== 'active';

/** The site cannot reach the sub-account. A bot the system disabled is told apart: it has a state of its own. */
export const isLinkLost = (connection: Connection): boolean =>
  connection.status !== 'disabled' && !connection.account.isUsable;

/**
 * An admin switched the strategy off and then on again. The system paused the bot with it and leaves it off until its owner turns it on,
 * so the person is told once that the strategy is back.
 */
export const strategyCameBack = (connection: Connection): boolean =>
  !isStrategyOff(connection) &&
  connection.status === 'paused' &&
  connection.pauseReason === 'strategy_deactivated';

/**
 * The exchange refused the bot's key and the system stopped the bot; its owner has since replaced the key and the exchange accepted the new
 * one. The bot stays off until its owner turns it on, so the person is told that the new key is fine and nothing more will happen by itself.
 * (While the account is still unusable the bot reads "no link", with the words of a lost link.)
 */
export const keyCameBack = (connection: Connection): boolean =>
  connection.status === 'paused' &&
  connection.pauseReason === 'key_rejected' &&
  connection.account.isUsable;

/**
 * The state of one bot. A bot reads `running` only when its owner, its strategy and its link are all on: one that trades nothing must
 * never read "פעיל". The order is the order of the reasons a bot is stopped: the strategy first, then the link, then the system.
 */
export const botStateOf = (connection: Connection): BotState => {
  if (isStrategyOff(connection)) return 'strategy-off';
  if (isLinkLost(connection)) return 'no-link';
  if (connection.status === 'disabled') return 'disabled';
  return connection.status === 'active' ? 'running' : 'off';
};
