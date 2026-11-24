import { describe, expect, it } from 'vitest';
import { SignalModel } from '../../../platform/db/models.js';
import { seedSignal, seedStrategy } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { SIGNAL_MAX_ATTEMPTS } from '../engine.constants.js';
import { claimNextSignal } from './claim-signal.js';

useMemoryMongo();

const NOW = new Date('2026-06-01T12:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('claimNextSignal', () => {
  it('takes the oldest pending signal, marks it processing and counts the attempt', async () => {
    const strategy = await seedStrategy();
    const newer = await seedSignal(strategy._id, { receivedAt: at(1) });
    const older = await seedSignal(strategy._id, { receivedAt: at(5) });

    const claimed = await claimNextSignal({ workerId: 'worker-a', now: () => NOW });

    expect(claimed?._id.toString()).toBe(older._id.toString());
    expect(claimed).toMatchObject({ status: 'processing', attempts: 1, lockedBy: 'worker-a' });
    expect(claimed?.lockedAt).toEqual(NOW);
    expect((await SignalModel.findById(newer._id))?.status).toBe('pending');
  });

  it('breaks a tie of time by the order the signals were made in', async () => {
    const strategy = await seedStrategy();
    const first = await seedSignal(strategy._id, { receivedAt: at(2) });
    await seedSignal(strategy._id, { receivedAt: at(2) });

    const claimed = await claimNextSignal({ workerId: 'w', now: () => NOW });

    expect(claimed?._id.toString()).toBe(first._id.toString());
  });

  it('gives nothing when there is nothing pending, and never a signal that is already being worked on', async () => {
    const strategy = await seedStrategy();
    await seedSignal(strategy._id, { receivedAt: at(5), status: 'processing' });
    await seedSignal(strategy._id, { receivedAt: at(4), status: 'completed' });
    await seedSignal(strategy._id, { receivedAt: at(3), status: 'failed' });

    expect(await claimNextSignal({ workerId: 'w', now: () => NOW })).toBeNull();
  });

  it('gives one signal to only one of two workers that ask at the same moment', async () => {
    const strategy = await seedStrategy();
    await seedSignal(strategy._id, { receivedAt: at(5) });

    const results = await Promise.all([
      claimNextSignal({ workerId: 'a', now: () => NOW }),
      claimNextSignal({ workerId: 'b', now: () => NOW }),
    ]);

    expect(results.filter((result) => result !== null)).toHaveLength(1);
  });

  it('does not take a signal that has used all its attempts', async () => {
    const strategy = await seedStrategy();
    await seedSignal(strategy._id, { receivedAt: at(5), attempts: SIGNAL_MAX_ATTEMPTS });

    expect(await claimNextSignal({ workerId: 'w', now: () => NOW })).toBeNull();
  });

  describe('a signal that was put back to wait for an earlier one', () => {
    it('is not taken until its time, and is taken from that moment on', async () => {
      const strategy = await seedStrategy();
      await seedSignal(strategy._id, {
        receivedAt: at(5),
        nextClaimAt: new Date(NOW.getTime() + 3_000),
      });

      expect(await claimNextSignal({ workerId: 'w', now: () => NOW })).toBeNull();
      expect(
        await claimNextSignal({ workerId: 'w', now: () => new Date(NOW.getTime() + 3_000) }),
      ).not.toBeNull();
    });

    it('does not hold back the signals of other strategies, which are claimed meanwhile', async () => {
      const waiting = await seedStrategy();
      const other = await seedStrategy();
      await seedSignal(waiting._id, {
        receivedAt: at(5),
        nextClaimAt: new Date(NOW.getTime() + 3_000),
      });
      const free = await seedSignal(other._id, { receivedAt: at(1) });

      const claimed = await claimNextSignal({ workerId: 'w', now: () => NOW });

      expect(claimed?._id.toString()).toBe(free._id.toString());
    });

    it('is the same as any other signal once it has been claimed again: the field is only a wait', async () => {
      const strategy = await seedStrategy();
      const back = await seedSignal(strategy._id, {
        receivedAt: at(5),
        nextClaimAt: new Date(NOW.getTime() - 1),
      });

      const claimed = await claimNextSignal({ workerId: 'w', now: () => NOW });

      expect(claimed?._id.toString()).toBe(back._id.toString());
      expect(claimed).toMatchObject({ status: 'processing', attempts: 1 });
    });
  });
});
