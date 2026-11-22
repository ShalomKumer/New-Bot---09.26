import { describe, expect, it } from 'vitest';
import type { Connection } from '../../../api/botsClient.js';
import { isStrategyOff } from '../../../lib/bots/botState.js';
import { UNKNOWN_STRATEGY_NAME } from '../../../lib/bots/botWords.js';
import { botOf, EVERY_BOT } from '../../../test/everyBot.js';
import { GROUPED_FROM, MAX_NAMED, summarizeOffStrategies } from './offStrategies.js';

/** A bot whose strategy was switched off, under the name of that strategy. */
const off = (id: string, name: string): Connection => {
  const bot = botOf('paused', 'paused', true, 'strategy_deactivated');
  return { ...bot, id, bot: bot.bot === null ? null : { ...bot.bot, name } };
};

const GONE = (id: string): Connection => ({ ...botOf('paused', null, true), id });

describe('summarizeOffStrategies (decided 2026-11-22: several bots whose strategy was switched off are said once)', () => {
  it('says it once from two bots, and names up to three strategies', () => {
    expect(GROUPED_FROM).toBe(2);
    expect(MAX_NAMED).toBe(3);
  });

  it('names the strategies in the order the bots came, with nothing left over up to three', () => {
    expect(summarizeOffStrategies([off('1', 'A'), off('2', 'B')])).toEqual({
      bots: 2,
      named: ['A', 'B'],
      more: 0,
    });
    expect(summarizeOffStrategies([off('1', 'A'), off('2', 'B'), off('3', 'C')])).toEqual({
      bots: 3,
      named: ['A', 'B', 'C'],
      more: 0,
    });
  });

  it('counts the bots that are not named: "and 1 more", "and 4 more"', () => {
    const four = ['A', 'B', 'C', 'D'].map((name, index) => off(String(index), name));
    expect(summarizeOffStrategies(four)).toEqual({ bots: 4, named: ['A', 'B', 'C'], more: 1 });

    const seven = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name, index) =>
      off(String(index), name),
    );
    expect(summarizeOffStrategies(seven)).toEqual({ bots: 7, named: ['A', 'B', 'C'], more: 4 });
  });

  it('names a strategy once however many of the person’s bots are on it, and still counts every bot', () => {
    const bots = [off('1', 'A'), off('2', 'A'), off('3', 'B'), off('4', 'C'), off('5', 'D')];

    // A has two bots: the named three cover four bots, and one is left over.
    expect(summarizeOffStrategies(bots)).toEqual({ bots: 5, named: ['A', 'B', 'C'], more: 1 });
    // Nothing is left over when the named strategies cover every bot.
    expect(summarizeOffStrategies([off('1', 'A'), off('2', 'A'), off('3', 'B')])).toEqual({
      bots: 3,
      named: ['A', 'B'],
      more: 0,
    });
  });

  it('names the strategies that are gone from the catalog once, under the one name they share', () => {
    expect(summarizeOffStrategies([GONE('1'), GONE('2'), GONE('3')])).toEqual({
      bots: 3,
      named: [UNKNOWN_STRATEGY_NAME],
      more: 0,
    });
  });

  it('keeps every bot in the count of every combination the API can send, and "more" only when three are named', () => {
    const switchedOff = EVERY_BOT.filter(isStrategyOff);
    // The sample bots share a name; give each its own, so that the cut at three is reached.
    const apart = switchedOff.map((bot, index) => ({
      ...bot,
      bot: bot.bot === null ? null : { ...bot.bot, name: `S${index % 9}` },
    }));

    for (const bots of [switchedOff, apart]) {
      const summary = summarizeOffStrategies(bots);
      const covered = bots.filter((bot) =>
        summary.named.includes(bot.bot?.name ?? UNKNOWN_STRATEGY_NAME),
      ).length;

      expect(summary.bots).toBe(bots.length);
      expect(summary.named.length).toBeLessThanOrEqual(MAX_NAMED);
      expect(new Set(summary.named).size).toBe(summary.named.length);
      expect(covered + summary.more).toBe(summary.bots);
      if (summary.more > 0) expect(summary.named).toHaveLength(MAX_NAMED);
    }
  });

  it('has nothing to say about no bots', () => {
    expect(summarizeOffStrategies([])).toEqual({ bots: 0, named: [], more: 0 });
  });
});
