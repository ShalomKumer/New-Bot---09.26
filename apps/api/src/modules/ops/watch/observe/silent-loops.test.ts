import { describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../../../test/helpers.js';
import { armPulse, storePulse } from '../../heartbeat/pulse.js';
import { LOOP_SILENT_AFTER_MS, OPS_LOOPS } from '../../ops.constants.js';
import { observeLoops } from './silent-loops.js';

useMemoryMongo();

const HOUR = 3_600_000;
const NOW = new Date('2027-01-10T12:00:00Z');
const ago = (ms: number): Date => new Date(NOW.getTime() - ms);

/** Every loop but the copy beats now, so only the copy is in question. */
const othersWell = async (): Promise<void> => {
  for (const loop of OPS_LOOPS) if (loop !== 'backup') await storePulse(loop, NOW);
};

const silentBackup = (result: Awaited<ReturnType<typeof observeLoops>>) =>
  result.found.some((p) => p.kind === 'loop_silent' && p.loop === 'backup');
const unsureBackup = (result: Awaited<ReturnType<typeof observeLoops>>) =>
  result.unsure.includes('loop_silent:backup');

describe('the copy of the database, in the loops that are watched', () => {
  it('is silent after 26 hours and not before', () => {
    expect(LOOP_SILENT_AFTER_MS.backup).toBe(26 * HOUR);
  });

  it('is well with a copy of yesterday, even when the API has just started', async () => {
    await othersWell();
    await storePulse('backup', ago(20 * HOUR));
    const result = await observeLoops({ now: NOW, watchingSince: NOW });
    expect(silentBackup(result)).toBe(false);
    expect(unsureBackup(result)).toBe(false);
  });

  it('is silent at once when its last copy is older than 26 hours, however short a time the API has been watching', async () => {
    await othersWell();
    await storePulse('backup', ago(26 * HOUR + 1));
    const result = await observeLoops({ now: NOW, watchingSince: ago(60_000) });
    expect(silentBackup(result)).toBe(true);
  });

  it('with no copy ever: unsure while the watch is younger than 26 hours, silent after', async () => {
    await othersWell();
    const young = await observeLoops({ now: NOW, watchingSince: ago(10 * HOUR) });
    expect(silentBackup(young)).toBe(false);
    expect(unsureBackup(young)).toBe(true);
    const old = await observeLoops({ now: NOW, watchingSince: ago(26 * HOUR + 1) });
    expect(silentBackup(old)).toBe(true);
  });

  it('with no copy ever, counts the silence from the moment the loop first ran, so a restart of the API cannot keep it quiet', async () => {
    await othersWell();
    await armPulse('backup', ago(27 * HOUR));
    // The API was restarted a minute ago: the watch is young, but the copy has been missing for 27 hours.
    const result = await observeLoops({ now: NOW, watchingSince: ago(60_000) });
    expect(silentBackup(result)).toBe(true);
  });

  it('with no copy ever and the loop armed less than 26 hours ago: not yet, and unsure rather than well', async () => {
    await othersWell();
    await armPulse('backup', ago(2 * HOUR));
    const result = await observeLoops({ now: NOW, watchingSince: ago(30 * HOUR) });
    expect(silentBackup(result)).toBe(false);
    expect(unsureBackup(result)).toBe(true);
  });

  it('is well when a copy came after the loop was armed, however long ago it was armed', async () => {
    await othersWell();
    await armPulse('backup', ago(100 * HOUR));
    await storePulse('backup', ago(HOUR));
    const result = await observeLoops({ now: NOW, watchingSince: ago(60_000) });
    expect(silentBackup(result)).toBe(false);
    expect(unsureBackup(result)).toBe(false);
  });

  it('is judged exactly at the limit: 26 hours is still well', async () => {
    await othersWell();
    await storePulse('backup', ago(26 * HOUR));
    expect(silentBackup(await observeLoops({ now: NOW, watchingSince: ago(HOUR) }))).toBe(false);
  });

  it('is not looked at where no copy is made', async () => {
    const loops = OPS_LOOPS.filter((loop) => loop !== 'backup');
    for (const loop of loops) await storePulse(loop, NOW);
    const result = await observeLoops({ now: NOW, watchingSince: ago(100 * HOUR), loops });
    expect(silentBackup(result)).toBe(false);
    expect(unsureBackup(result)).toBe(false);
  });

  it('leaves the other loops as they were: an old pulse right after a start is not judged', async () => {
    await storePulse('engine', ago(10 * 60_000));
    await storePulse('account_monitor', NOW);
    await storePulse('balance', NOW);
    await storePulse('mail', NOW);
    await storePulse('backup', NOW);
    const result = await observeLoops({ now: NOW, watchingSince: ago(60_000) });
    expect(result.found).toEqual([]);
    expect(result.unsure).toEqual(['loop_silent:engine']);
  });
});
