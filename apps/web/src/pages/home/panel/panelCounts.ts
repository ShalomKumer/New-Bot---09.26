import type { Connection } from '../../../api/botsClient.js';
import { botStateOf } from '../../../lib/bots/botState.js';

/** The four counts of the control panel's statistics: every bot is in exactly one of the last three, so the total is their sum. */
export interface PanelCounts {
  readonly total: number;
  readonly running: number;
  readonly idle: number;
  /** Strategy switched off, no link to the sub-account, or disabled by the system. */
  readonly attention: number;
}

/**
 * Counts the person's own bots from their real state (docs/design/home.md, "The signed-in home", rules 1 and 4: a count of bots is
 * not a result, and no figure of money is here). A bot that is off - including one whose strategy came back, which waits for its
 * owner - is "idle"; everything that stops a bot against its owner's wish needs attention.
 */
export const countBots = (connections: readonly Connection[]): PanelCounts => {
  let running = 0;
  let idle = 0;
  let attention = 0;

  for (const connection of connections) {
    const state = botStateOf(connection);
    if (state === 'running') running += 1;
    else if (state === 'off') idle += 1;
    else attention += 1;
  }

  return { total: connections.length, running, idle, attention };
};
