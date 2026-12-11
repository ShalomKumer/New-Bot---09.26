import type { BotStatus, ConnectionPauseReason } from '@app/shared';
import type { Connection } from '../api/botsClient.js';
import { sampleConnection, sampleConnectionAccount } from './fakeBotsClient.js';

/** A bot of the given owner status, strategy and link; the strategy `null` is one that is gone from the catalog. */
export const botOf = (
  status: Connection['status'],
  strategy: BotStatus | null,
  usable: boolean,
  pauseReason?: ConnectionPauseReason,
): Connection => {
  const base = sampleConnection();
  return {
    ...base,
    status,
    bot: strategy === null || base.bot === null ? null : { ...base.bot, status: strategy },
    account: sampleConnectionAccount({ isUsable: usable }),
    ...(pauseReason === undefined ? {} : { pauseReason }),
  };
};

const STATUSES: readonly Connection['status'][] = ['active', 'paused', 'disabled'];
const STRATEGIES: readonly (BotStatus | null)[] = [null, 'draft', 'active', 'paused', 'retired'];
const LINKS: readonly boolean[] = [true, false];
const REASONS: readonly (undefined | ConnectionPauseReason)[] = [
  undefined,
  'strategy_deactivated',
  'key_rejected',
];

/** Every combination the API can send: the owner's status, the strategy, the link and the reason it was paused (3 x 5 x 2 x 3). */
export const EVERY_BOT: readonly Connection[] = STATUSES.flatMap((status) =>
  STRATEGIES.flatMap((strategy) =>
    LINKS.flatMap((usable) => REASONS.map((reason) => botOf(status, strategy, usable, reason))),
  ),
);

/**
 * The same bots on the real exchange: the signed-in home shows real money only (2026-12-10), so a test of that page puts its bots on the
 * real market, and a test of what the page leaves out keeps one on the play market.
 */
export const realMoney = (bots: readonly Connection[]): Connection[] =>
  bots.map((bot) => ({ ...bot, account: { ...bot.account, network: 'mainnet' } }));
