import { describe, expect, it } from 'vitest';
import { botOf, EVERY_BOT } from '../../../test/everyBot.js';
import { countBots } from './panelCounts.js';

describe('countBots (the statistics of the control panel, docs/design/home.md)', () => {
  it('counts nothing for a person with no bots', () => {
    expect(countBots([])).toEqual({ total: 0, running: 0, idle: 0, attention: 0 });
  });

  it('counts the bots that run, the ones that do not, and the ones that need attention', () => {
    const counts = countBots([
      botOf('active', 'active', true),
      botOf('active', 'active', true),
      botOf('paused', 'active', true),
      botOf('active', 'paused', true),
    ]);

    expect(counts).toEqual({ total: 4, running: 2, idle: 1, attention: 1 });
  });

  it('counts a bot whose strategy came back as not running: it stays off until its owner turns it on', () => {
    expect(countBots([botOf('paused', 'active', true, 'strategy_deactivated')])).toEqual({
      total: 1,
      running: 0,
      idle: 1,
      attention: 0,
    });
  });

  it('counts every kind of trouble as a bot that needs attention: its strategy off, no link to the sub-account, disabled by the system', () => {
    const counts = countBots([
      botOf('active', 'retired', true),
      botOf('active', null, true),
      botOf('active', 'active', false),
      botOf('disabled', 'active', true),
    ]);

    expect(counts).toEqual({ total: 4, running: 0, idle: 0, attention: 4 });
  });

  it('puts every bot the API can send in exactly one of the three, so that the total is their sum', () => {
    for (const connection of EVERY_BOT) {
      const counts = countBots([connection]);

      expect(counts.total).toBe(1);
      expect(counts.running + counts.idle + counts.attention, JSON.stringify(connection)).toBe(1);
    }
    const all = countBots(EVERY_BOT);
    expect(all.total).toBe(EVERY_BOT.length);
    expect(all.running + all.idle + all.attention).toBe(all.total);
  });

  it('counts a running bot only when its owner, its strategy and its link are all on', () => {
    const running = EVERY_BOT.filter(
      (connection) =>
        connection.status === 'active' &&
        connection.bot?.status === 'active' &&
        connection.account.isUsable,
    );

    expect(countBots(EVERY_BOT).running).toBe(running.length);
  });
});
