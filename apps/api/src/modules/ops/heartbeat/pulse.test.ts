import { describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../../test/helpers.js';
import { OpsHeartbeatModel } from './heartbeat.model.js';
import { armPulse, readPulse, storePulse } from './pulse.js';

useMemoryMongo();

const FIRST = new Date('2027-01-01T10:00:00Z');
const LATER = new Date('2027-01-02T10:00:00Z');

describe('arming a loop', () => {
  it('writes down the first moment once, and a later call changes nothing', async () => {
    await armPulse('backup', FIRST);
    await armPulse('backup', LATER);
    const rows = await OpsHeartbeatModel.find({ loop: 'backup' }).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.armedAt).toEqual(FIRST);
  });

  it('is not a pulse: the loop has still never finished a pass', async () => {
    await armPulse('backup', FIRST);
    expect(await readPulse('backup')).toBeNull();
    expect((await OpsHeartbeatModel.findOne({ loop: 'backup' }).lean())?.beatAt).toBeUndefined();
  });

  it('keeps the first moment when the loop then beats, and the pulse is read as before', async () => {
    await armPulse('backup', FIRST);
    await storePulse('backup', LATER);
    expect(await readPulse('backup')).toEqual(LATER);
    expect((await OpsHeartbeatModel.findOne({ loop: 'backup' }).lean())?.armedAt).toEqual(FIRST);
  });

  it('leaves a loop that already beat as it was', async () => {
    await storePulse('backup', FIRST);
    await armPulse('backup', LATER);
    expect(await readPulse('backup')).toEqual(FIRST);
  });
});
