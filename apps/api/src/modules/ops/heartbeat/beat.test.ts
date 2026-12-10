import { describe, expect, it, vi } from 'vitest';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../../test/helpers.js';
import type { OpsLoop } from '../ops.constants.js';
import { beating, createBeat } from './beat.js';
import { OpsHeartbeatModel } from './heartbeat.model.js';

useMemoryMongo();

const logger = createTestLogger(createTestEnv());

const START = new Date('2027-01-01T10:00:00Z');

const clock = () => {
  let at = START.getTime();
  return {
    now: () => new Date(at),
    pass: (ms: number) => {
      at += ms;
    },
  };
};

const beatAtOf = async (loop: OpsLoop) =>
  (await OpsHeartbeatModel.findOne({ loop }).lean())?.beatAt?.getTime();

describe('the pulse of a loop', () => {
  it('is stored with the moment of the pass, one row per loop', async () => {
    const time = clock();
    await createBeat({ loop: 'engine', logger, now: time.now })();
    await createBeat({ loop: 'mail', logger, now: time.now })();

    expect(await beatAtOf('engine')).toBe(START.getTime());
    expect(await OpsHeartbeatModel.countDocuments()).toBe(2);
  });

  it('is written at most once in thirty seconds', async () => {
    const time = clock();
    const written: Date[] = [];
    const beat = createBeat({
      loop: 'engine',
      logger,
      now: time.now,
      alsoWrite: (at) => written.push(at),
    });

    await beat();
    time.pass(29_999);
    await beat();
    expect(await beatAtOf('engine')).toBe(START.getTime());
    expect(written).toHaveLength(1);

    time.pass(1);
    await beat();
    expect(await beatAtOf('engine')).toBe(START.getTime() + 30_000);
    expect(written).toHaveLength(2);
    expect(await OpsHeartbeatModel.countDocuments()).toBe(1);
  });

  it('never rejects when it cannot be written, and tries again on the next pass', async () => {
    const time = clock();
    const beat = createBeat({ loop: 'engine', logger, now: time.now });
    const failing = vi
      .spyOn(OpsHeartbeatModel, 'updateOne')
      .mockRejectedValueOnce(new Error('database gone'));

    await expect(beat()).resolves.toBeUndefined();
    expect(await OpsHeartbeatModel.countDocuments()).toBe(0);

    await beat();
    expect(await beatAtOf('engine')).toBe(START.getTime());
    failing.mockRestore();
  });

  it('says that it cannot be written once in thirty seconds, while it keeps trying', async () => {
    const time = clock();
    const beat = createBeat({ loop: 'engine', logger, now: time.now });
    const failing = vi
      .spyOn(OpsHeartbeatModel, 'updateOne')
      .mockRejectedValue(new Error('writes refused'));
    const logged = vi.spyOn(logger, 'error');

    await beat();
    time.pass(1_000);
    await beat();
    expect(failing).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledTimes(1);

    time.pass(29_000);
    await beat();
    expect(logged).toHaveBeenCalledTimes(2);
    failing.mockRestore();
    logged.mockRestore();
  });

  it('follows a pass that finished, and not one that threw', async () => {
    const beat = vi.fn(() => Promise.resolve());

    await beating(() => Promise.resolve(), beat)();
    expect(beat).toHaveBeenCalledTimes(1);

    await expect(beating(() => Promise.reject(new Error('tick')), beat)()).rejects.toThrow('tick');
    expect(beat).toHaveBeenCalledTimes(1);
  });
});
