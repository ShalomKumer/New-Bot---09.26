import { describe, expect, it } from 'vitest';
import type { Connection } from '../../api/botsClient.js';
import { sampleConnection, sampleConnectionAccount } from '../../test/fakeBotsClient.js';
import type { BotStatus } from '@app/shared';
import {
  botStateOf,
  isLinkLost,
  isStrategyOff,
  strategyCameBack,
  type BotState,
} from './botState.js';

/** A bot of the given owner status, strategy and link; the strategy `null` is one that is gone from the catalog. */
const bot = (
  status: Connection['status'],
  strategy: BotStatus | null,
  usable: boolean,
  pauseReason?: 'strategy_deactivated',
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
const REASONS: readonly (undefined | 'strategy_deactivated')[] = [
  undefined,
  'strategy_deactivated',
];

/** Every combination the API can send: the owner's status, the strategy, the link and the reason it was paused. */
const EVERY_BOT = STATUSES.flatMap((status) =>
  STRATEGIES.flatMap((strategy) =>
    LINKS.flatMap((usable) => REASONS.map((reason) => bot(status, strategy, usable, reason))),
  ),
);

describe('botStateOf', () => {
  it.each<[string, Connection, BotState]>([
    ['on, the strategy on, the link up', bot('active', 'active', true), 'running'],
    ['paused by its owner', bot('paused', 'active', true), 'off'],
    [
      'paused because the strategy was switched off, and the strategy is back',
      bot('paused', 'active', true, 'strategy_deactivated'),
      'off',
    ],
    [
      'the strategy was switched off by an admin',
      bot('paused', 'paused', true, 'strategy_deactivated'),
      'strategy-off',
    ],
    ['the strategy is a draft or retired', bot('active', 'retired', true), 'strategy-off'],
    ['the strategy is gone from the catalog', bot('active', null, true), 'strategy-off'],
    ['on, but the site cannot reach the sub-account', bot('active', 'active', false), 'no-link'],
    [
      'paused, and the site cannot reach the sub-account',
      bot('paused', 'active', false),
      'no-link',
    ],
    ['disabled by the system', bot('disabled', 'active', true), 'disabled'],
    [
      'disabled, and the link is down: it is disabled, not "no link"',
      bot('disabled', 'active', false),
      'disabled',
    ],
    [
      'the strategy off wins over everything else',
      bot('disabled', 'retired', false),
      'strategy-off',
    ],
    ['the strategy off wins over a lost link', bot('active', 'paused', false), 'strategy-off'],
  ])('%s', (_name, connection, expected) => {
    expect(botStateOf(connection)).toBe(expected);
  });

  it('never says "running" unless the owner, the strategy and the link are all on (a bot that trades nothing must not read "פעיל")', () => {
    for (const connection of EVERY_BOT) {
      const allOn =
        connection.status === 'active' &&
        connection.bot?.status === 'active' &&
        connection.account.isUsable;
      expect(botStateOf(connection) === 'running', JSON.stringify(connection)).toBe(allOn);
    }
  });

  it('names exactly one of the five states for every combination', () => {
    const states = new Set<BotState>(['running', 'off', 'strategy-off', 'no-link', 'disabled']);
    expect(EVERY_BOT).toHaveLength(3 * 5 * 2 * 2);
    for (const connection of EVERY_BOT) expect(states.has(botStateOf(connection))).toBe(true);
  });

  it('agrees with the three conditions it is made of', () => {
    for (const connection of EVERY_BOT) {
      const state = botStateOf(connection);
      expect(state === 'strategy-off').toBe(isStrategyOff(connection));
      expect(state === 'no-link').toBe(!isStrategyOff(connection) && isLinkLost(connection));
    }
  });
});

describe('isStrategyOff', () => {
  it('is true for a strategy that is not active and for one that is gone', () => {
    expect(isStrategyOff(bot('active', 'active', true))).toBe(false);
    expect(isStrategyOff(bot('active', 'paused', true))).toBe(true);
    expect(isStrategyOff(bot('active', 'draft', true))).toBe(true);
    expect(isStrategyOff(bot('active', 'retired', true))).toBe(true);
    expect(isStrategyOff(bot('active', null, true))).toBe(true);
  });
});

describe('isLinkLost', () => {
  it('is true when the sub-account cannot be reached, except for a bot the system disabled', () => {
    expect(isLinkLost(bot('active', 'active', true))).toBe(false);
    expect(isLinkLost(bot('active', 'active', false))).toBe(true);
    expect(isLinkLost(bot('paused', 'active', false))).toBe(true);
    expect(isLinkLost(bot('disabled', 'active', false))).toBe(false);
  });
});

describe('strategyCameBack', () => {
  it('is true only for a bot the system paused with its strategy, whose strategy is active again', () => {
    expect(strategyCameBack(bot('paused', 'active', true, 'strategy_deactivated'))).toBe(true);
    expect(strategyCameBack(bot('paused', 'paused', true, 'strategy_deactivated'))).toBe(false);
    expect(strategyCameBack(bot('paused', 'active', true))).toBe(false);
    expect(strategyCameBack(bot('active', 'active', true, 'strategy_deactivated'))).toBe(false);
    expect(strategyCameBack(bot('paused', null, true, 'strategy_deactivated'))).toBe(false);
  });
});
