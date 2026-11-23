import { describe, expect, it } from 'vitest';
import { SignalModel } from '../../../platform/db/models.js';
import { seedSignal, seedStrategy } from '../../../test/engine-fixtures.js';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../../test/helpers.js';
import { SIGNAL_LOCK_MS, SIGNAL_MAX_ATTEMPTS } from '../engine.constants.js';
import { reapStuckSignals } from './signal-reaper.js';

useMemoryMongo();

const NOW = new Date('2026-06-01T12:00:00Z');
const logger = createTestLogger(createTestEnv());
const lockedAgo = (ms: number) => new Date(NOW.getTime() - ms);

describe('reapStuckSignals', () => {
  it('gives a signal back whose worker went quiet, so another claim takes it', async () => {
    const strategy = await seedStrategy();
    const stuck = await seedSignal(strategy._id, {
      status: 'processing',
      attempts: 1,
      lockedAt: lockedAgo(SIGNAL_LOCK_MS + 1),
      lockedBy: 'dead-worker',
    });

    const result = await reapStuckSignals({ now: () => NOW, logger });

    expect(result).toEqual({ requeued: 1, failed: 0 });
    const after = await SignalModel.findById(stuck._id);
    expect(after?.status).toBe('pending');
    expect(after?.lockedAt).toBeUndefined();
    expect(after?.lockedBy).toBeUndefined();
    expect(after?.attempts).toBe(1);
  });

  it('leaves alone a signal whose lock is still good, and one that is over', async () => {
    const strategy = await seedStrategy();
    await seedSignal(strategy._id, {
      status: 'processing',
      attempts: 1,
      lockedAt: lockedAgo(SIGNAL_LOCK_MS - 5_000),
    });
    await seedSignal(strategy._id, { status: 'completed', attempts: 1 });

    expect(await reapStuckSignals({ now: () => NOW, logger })).toEqual({ requeued: 0, failed: 0 });
  });

  it('ends a signal that ran out of attempts as failed, with a reason of ours', async () => {
    const strategy = await seedStrategy();
    const stuck = await seedSignal(strategy._id, {
      status: 'processing',
      attempts: SIGNAL_MAX_ATTEMPTS,
      lockedAt: lockedAgo(SIGNAL_LOCK_MS + 1),
    });

    const result = await reapStuckSignals({ now: () => NOW, logger });

    expect(result).toEqual({ requeued: 0, failed: 1 });
    const after = await SignalModel.findById(stuck._id);
    expect(after).toMatchObject({ status: 'failed', error: 'attempts_exhausted' });
    expect(after?.processedAt).toEqual(NOW);
  });
});
