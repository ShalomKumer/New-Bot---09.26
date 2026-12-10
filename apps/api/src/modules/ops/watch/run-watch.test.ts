import type { SignalStatus } from '@app/shared';
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../../test/helpers.js';
import type { Market } from '../../exchange-health/exchange-health.js';
import { ExchangeHealthModel } from '../../exchange-health/exchange-health.model.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { MailOutboxModel } from '../../mail-outbox/outbox.model.js';
import { SignalModel } from '../../signals/signal.model.js';
import { OpsHeartbeatModel } from '../heartbeat/heartbeat.model.js';
import { OpsProblemModel } from './problem.model.js';
import { OPS_LOOPS, type OpsLoop } from '../ops.constants.js';
import type { Problem } from './problem.types.js';
import { runWatch } from './run-watch.js';
import type { Moment } from './tell-problems.js';

useMemoryMongo();

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const START = new Date('2027-01-01T10:00:00Z').getTime();

/** The markets switched on in the scene; a test may switch one off. */
const SWITCHED_ON: readonly Market[] = [
  { exchange: 'binance', network: 'testnet' },
  { exchange: 'binance', network: 'mainnet' },
  { exchange: 'bybit', network: 'testnet' },
];

interface Told {
  readonly problem: Problem;
  readonly moment: Moment;
  readonly at: Date;
}

/** A watch with a clock the test moves and a list of what it told. */
const scene = () => {
  let at = START;
  let watchingSince = START;
  let deliver = true;
  let markets = SWITCHED_ON;
  const told: Told[] = [];
  const tell = (problem: Problem, moment: Moment, when: Date) => {
    if (deliver) told.push({ problem, moment, at: when });
    return Promise.resolve(deliver);
  };
  const look = () =>
    runWatch({ now: () => new Date(at), watchingSince: new Date(watchingSince), markets, tell });
  return {
    told,
    look,
    ago: (ms: number) => new Date(at - ms),
    pass: (ms: number) => {
      at += ms;
    },
    /** The API starts again: what it has not seen in full it does not judge. */
    restart: () => {
      watchingSince = at;
    },
    switchOn: (only: readonly Market[]) => {
      markets = only;
    },
    mailWorks: (works: boolean) => {
      deliver = works;
    },
    /** Every loop but the named ones beats now. */
    beatAll: async (...silent: OpsLoop[]) => {
      for (const loop of OPS_LOOPS) {
        if (silent.includes(loop)) continue;
        await OpsHeartbeatModel.updateOne(
          { loop },
          { $set: { beatAt: new Date(at) } },
          { upsert: true },
        );
      }
    },
  };
};

type Scene = ReturnType<typeof scene>;

const signal = (receivedAt: Date, status: SignalStatus = 'pending') =>
  SignalModel.create({
    botId: new Types.ObjectId(),
    action: 'buy',
    symbol: 'BTCUSDT',
    price: '100',
    dedupeKey: new Types.ObjectId().toString(),
    status,
    receivedAt,
  });

const givenUpMail = (doneAt: Date) =>
  MailOutboxModel.create({
    kind: 'strategy_deactivated',
    userId: new Types.ObjectId(),
    key: new Types.ObjectId().toString(),
    subjectId: new Types.ObjectId(),
    occurredAt: doneAt,
    nextAttemptAt: doneAt,
    status: 'given_up',
    doneAt,
  });

/** Makes the engine loop silent for longer than it may be, with the others well, and looks. */
const silentEngine = async (s: Scene) => {
  await s.beatAll();
  s.pass(5 * MINUTE + 1);
  await s.beatAll('engine');
  return s.look();
};

describe('a loop of the worker', () => {
  it('is not judged before the watch has seen its whole silence', async () => {
    const s = scene();

    s.pass(5 * MINUTE);
    expect((await s.look()).healthy).toBe(true);
    expect(s.told).toEqual([]);

    s.pass(1);
    expect((await s.look()).healthy).toBe(false);
    expect(s.told.map((t) => [t.problem, t.moment])).toEqual([
      [{ kind: 'loop_silent', loop: 'engine' }, 'started'],
    ]);
  });

  it('is told once while it stays silent, and once when it is back', async () => {
    const s = scene();
    await silentEngine(s);

    s.pass(MINUTE);
    await s.beatAll('engine');
    await s.look();
    expect(s.told).toHaveLength(1);

    s.pass(MINUTE);
    await s.beatAll();
    expect((await s.look()).healthy).toBe(true);
    s.pass(MINUTE);
    await s.beatAll();
    await s.look();

    expect(s.told.map((t) => t.moment)).toEqual(['started', 'ended']);
  });

  it('stays open, and untold as over, when only the API started again', async () => {
    const s = scene();
    await silentEngine(s);

    s.pass(MINUTE);
    s.restart();
    await s.beatAll('engine');

    expect((await s.look()).healthy).toBe(false);
    expect(s.told.map((t) => t.moment)).toEqual(['started']);
  });
});

/** `count` looks of one admin account in the security log, written a minute ago. */
const looks = (admin: Types.ObjectId, count: number, at: Date) =>
  AuditLogModel.insertMany(
    Array.from({ length: count }, () => ({
      actorUserId: admin,
      action: 'admin.users_list',
      outcome: 'success' as const,
      createdAt: at,
    })),
  );

describe('the looks of an admin at people', () => {
  it('start an alarm above 60 an hour, with the count and no name, and end it an hour after the last look', async () => {
    const s = scene();
    await s.beatAll();
    await looks(new Types.ObjectId(), 61, s.ago(MINUTE));

    // The alarm is told, and it is no fault of the site: the sign of life to the outside service goes on.
    expect((await s.look()).healthy).toBe(true);
    expect(s.told.map((t) => [t.problem, t.moment])).toEqual([
      [{ kind: 'admin_looks_heavy', count: 61 }, 'started'],
    ]);
    expect(await OpsProblemModel.countDocuments({ open: true, kind: 'admin_looks_heavy' })).toBe(1);

    // Still inside the hour: still open, and not told again.
    s.pass(30 * MINUTE);
    await s.beatAll();
    await s.look();
    expect(await OpsProblemModel.countDocuments({ open: true, kind: 'admin_looks_heavy' })).toBe(1);
    expect(s.told).toHaveLength(1);

    // An hour after the looks: over, and told once.
    s.pass(31 * MINUTE);
    await s.beatAll();
    expect((await s.look()).healthy).toBe(true);
    expect(await OpsProblemModel.countDocuments({ open: true, kind: 'admin_looks_heavy' })).toBe(0);
    s.pass(MINUTE);
    await s.beatAll();
    await s.look();
    expect(s.told.map((t) => t.moment)).toEqual(['started', 'ended']);
  });

  it('do not hide a fault of the site that opens while the alarm is open: that one is not healthy', async () => {
    const s = scene();
    await s.beatAll();
    await looks(new Types.ObjectId(), 61, s.ago(MINUTE));
    expect((await s.look()).healthy).toBe(true);

    await signal(s.ago(6 * MINUTE));
    s.pass(MINUTE);
    await s.beatAll();
    await looks(new Types.ObjectId(), 61, s.ago(MINUTE));
    expect((await s.look()).healthy).toBe(false);
  });

  it('are no alarm at 60', async () => {
    const s = scene();
    await s.beatAll();
    await looks(new Types.ObjectId(), 60, s.ago(MINUTE));
    expect((await s.look()).healthy).toBe(true);
    expect(s.told).toEqual([]);
  });
});

describe('telling', () => {
  it('sends one mail when two looks run at once', async () => {
    const s = scene();
    await s.beatAll();
    await signal(s.ago(6 * MINUTE));

    await Promise.all([s.look(), s.look()]);

    expect(s.told).toHaveLength(1);
  });

  it('tries again on the next look when the mail did not leave', async () => {
    const s = scene();
    await s.beatAll();
    await signal(s.ago(6 * MINUTE));
    s.mailWorks(false);
    await s.look();
    expect(s.told).toEqual([]);

    s.mailWorks(true);
    s.pass(MINUTE);
    await s.beatAll();
    await s.look();

    expect(s.told.map((t) => t.moment)).toEqual(['started']);
    expect(s.told[0]?.at.getTime()).toBe(START);
  });

  it('says nothing about an end when the start was never told', async () => {
    const s = scene();
    await s.beatAll();
    await signal(s.ago(6 * MINUTE));
    s.mailWorks(false);
    await s.look();

    await SignalModel.deleteMany({});
    s.mailWorks(true);
    s.pass(MINUTE);
    await s.beatAll();
    expect((await s.look()).healthy).toBe(true);

    expect(s.told).toEqual([]);
  });

  it('holds the next start of the same problem for an hour after the last one', async () => {
    const s = scene();
    const stuckThenFree = async (stuck: boolean) => {
      await SignalModel.deleteMany({});
      if (stuck) await signal(s.ago(6 * MINUTE));
      await s.beatAll();
      return s.look();
    };

    await stuckThenFree(true);
    s.pass(MINUTE);
    await stuckThenFree(false);
    s.pass(MINUTE);
    expect((await stuckThenFree(true)).healthy).toBe(false);
    expect(s.told.map((t) => t.moment)).toEqual(['started', 'ended']);

    s.pass(HOUR);
    await stuckThenFree(true);
    expect(s.told.map((t) => t.moment)).toEqual(['started', 'ended', 'started']);
  });

  it('goes on with the same episode when the problem is back before its end was told', async () => {
    const s = scene();
    await s.beatAll();
    await signal(s.ago(6 * MINUTE));
    await s.look();

    await SignalModel.deleteMany({});
    s.mailWorks(false);
    s.pass(MINUTE);
    await s.beatAll();
    await s.look();

    await signal(s.ago(6 * MINUTE));
    s.mailWorks(true);
    s.pass(2 * HOUR);
    await s.beatAll();
    await s.look();

    expect(s.told.map((t) => t.moment)).toEqual(['started']);
  });
});

describe('what counts as wrong', () => {
  const found = async (s: Scene) => {
    await s.beatAll();
    await s.look();
    return s.told.map((t) => t.problem);
  };

  it('counts the signals that are waiting or being worked on for more than five minutes', async () => {
    const s = scene();
    await signal(s.ago(6 * MINUTE), 'pending');
    await signal(s.ago(10 * MINUTE), 'processing');
    await signal(s.ago(4 * MINUTE), 'pending');
    await signal(s.ago(10 * MINUTE), 'completed');
    await signal(s.ago(10 * MINUTE), 'failed');

    expect(await found(s)).toEqual([{ kind: 'signals_stuck', count: 2 }]);
  });

  it('counts the mails given up within the last day', async () => {
    const s = scene();
    await givenUpMail(s.ago(HOUR));
    await givenUpMail(s.ago(25 * HOUR));

    expect(await found(s)).toEqual([{ kind: 'mails_given_up', count: 1 }]);
  });

  it('names an exchange that has been down for more than half an hour, and no other', async () => {
    const s = scene();
    await ExchangeHealthModel.create({
      exchange: 'binance',
      network: 'testnet',
      state: 'down',
      downSince: s.ago(31 * MINUTE),
    });
    await ExchangeHealthModel.create({
      exchange: 'binance',
      network: 'mainnet',
      state: 'down',
      downSince: s.ago(29 * MINUTE),
    });
    await ExchangeHealthModel.create({
      exchange: 'bybit',
      network: 'testnet',
      state: 'recovering',
      downSince: s.ago(HOUR),
    });

    expect(await found(s)).toEqual([
      { kind: 'market_down', exchange: 'binance', network: 'testnet' },
    ]);
  });

  it('does not watch a market that is switched off, and ends what was open about it', async () => {
    const s = scene();
    await ExchangeHealthModel.create({
      exchange: 'binance',
      network: 'mainnet',
      state: 'down',
      downSince: s.ago(HOUR),
    });
    await s.beatAll();
    expect((await s.look()).healthy).toBe(false);

    s.switchOn([{ exchange: 'binance', network: 'testnet' }]);
    s.pass(MINUTE);
    await s.beatAll();

    expect((await s.look()).healthy).toBe(true);
    expect(s.told.map((t) => t.moment)).toEqual(['started', 'ended']);
  });

  it('is nothing on a quiet site', async () => {
    const s = scene();

    expect(await found(s)).toEqual([]);
    expect((await s.look()).healthy).toBe(true);
  });
});
