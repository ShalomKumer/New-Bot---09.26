import { describe, expect, it } from 'vitest';
import type { Connection } from '../../api/botsClient.js';
import { botOf as bot, EVERY_BOT } from '../../test/everyBot.js';
import {
  botStateOf,
  isLinkLost,
  isStrategyOff,
  keyCameBack,
  strategyCameBack,
  type BotState,
} from './botState.js';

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
    expect(EVERY_BOT).toHaveLength(3 * 5 * 2 * 3);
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

describe('keyCameBack', () => {
  it('is true only for a bot the system stopped for its key, whose account the exchange accepts again', () => {
    expect(keyCameBack(bot('paused', 'active', true, 'key_rejected'))).toBe(true);
    // The link is still down: it reads "no link", with the words of a lost link.
    expect(keyCameBack(bot('paused', 'active', false, 'key_rejected'))).toBe(false);
    expect(keyCameBack(bot('paused', 'active', true))).toBe(false);
    expect(keyCameBack(bot('paused', 'active', true, 'strategy_deactivated'))).toBe(false);
    expect(keyCameBack(bot('active', 'active', true, 'key_rejected'))).toBe(false);
  });

  it('is never true together with the strategy coming back: one sentence of good news a bot', () => {
    for (const connection of EVERY_BOT) {
      expect(keyCameBack(connection) && strategyCameBack(connection)).toBe(false);
    }
  });
});
