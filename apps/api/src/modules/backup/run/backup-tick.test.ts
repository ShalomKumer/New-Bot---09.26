import { generateIdentity, identityToRecipient } from 'age-encryption';
import mongoose, { mongo } from 'mongoose';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Logger } from '../../../platform/logger.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { OpsHeartbeatModel } from '../../ops/heartbeat/heartbeat.model.js';
import { readPulse, storePulse } from '../../ops/heartbeat/pulse.js';
import { BACKUP_RETRY_AFTER_FAILURE_MS } from '../backup.constants.js';
import { BackupError } from '../backup.errors.js';
import { inspectCopy } from '../restore/restore-database.js';
import { openCopy } from '../seal/seal-copy.js';
import { linesOf } from '../seal/streams.js';
import type { CopyStore } from '../store/put-copy.js';
import { createBackupTick } from './backup-tick.js';

useMemoryMongo();

let identity = '';
let recipient = '';
beforeAll(async () => {
  identity = await generateIdentity();
  recipient = await identityToRecipient(identity);
});

const HOUR = 3_600_000;
const database = (): mongo.Db => {
  const db = mongoose.connection.db;
  if (db === undefined) throw new Error('no database');
  return db;
};

/** A tick over the memory database, a store that keeps what is put into it (or fails), a logger that keeps what it is told, and a clock. */
const scene = (startAt: string) => {
  let nowMs = new Date(startAt).getTime();
  const puts: Array<{ key: string; body: Uint8Array }> = [];
  let failWith: unknown = null;
  const store: CopyStore = {
    put: (key, body) => {
      if (failWith !== null) return Promise.reject(failWith as Error);
      puts.push({ key, body });
      return Promise.resolve();
    },
  };
  const info = vi.fn();
  const error = vi.fn();
  const logger = { info, error } as unknown as Logger;
  const tick = createBackupTick({
    db: database(),
    settings: { recipient },
    store,
    logger,
    now: () => new Date(nowMs),
  });
  return {
    tick,
    puts,
    info,
    error,
    pass: (ms: number) => {
      nowMs += ms;
    },
    setNow: (iso: string) => {
      nowMs = new Date(iso).getTime();
    },
    failWith: (reason: unknown) => {
      failWith = reason;
    },
    works: () => {
      failWith = null;
    },
  };
};

beforeEach(async () => {
  await database().collection('probe_rows').deleteMany({});
});

describe('the tick of the daily copy', () => {
  it('makes the first copy when there never was one, seals it, and only then stores the pulse', async () => {
    await database().collection('probe_rows').insertOne({ note: 'SENTINEL-IN-A-ROW' });
    const s = scene('2026-12-10T10:00:00Z');
    await s.tick();

    expect(s.puts).toHaveLength(1);
    expect(s.puts[0]?.key).toMatch(/^copies\/2026\/12\/skm-20261210T100000Z\.jsonl\.gz\.age$/);
    // Sealed: not readable without the private key, and readable with it.
    expect(Buffer.from(s.puts[0]?.body ?? []).toString('latin1')).not.toContain(
      'SENTINEL-IN-A-ROW',
    );
    const opened = await inspectCopy(
      linesOf(await openCopy({ sealed: s.puts[0]?.body ?? new Uint8Array(), identity })),
    );
    expect(opened.counts.probe_rows).toBe(1);
    expect(await readPulse('backup')).toEqual(new Date('2026-12-10T10:00:00Z'));
    expect(s.info).toHaveBeenCalledTimes(1);
  });

  it('writes down the first moment a copy was expected, once, whether or not the first copy works', async () => {
    const s = scene('2026-12-10T10:00:00Z');
    s.failWith(new BackupError('upload-failed', 'x', { status: 403, s3Code: 'AccessDenied' }));
    await s.tick();
    s.works();
    s.pass(BACKUP_RETRY_AFTER_FAILURE_MS);
    await s.tick();
    const row = await OpsHeartbeatModel.findOne({ loop: 'backup' }).lean();
    expect(row?.armedAt).toEqual(new Date('2026-12-10T10:00:00Z'));
    expect(row?.beatAt).toEqual(new Date('2026-12-10T11:00:00Z'));
  });

  it('makes nothing while the copy of the day is made, however many times it looks', async () => {
    const s = scene('2026-12-10T10:00:00Z');
    await s.tick();
    s.pass(5 * 60_000);
    await s.tick();
    s.pass(10 * HOUR);
    await s.tick();
    expect(s.puts).toHaveLength(1);
  });

  it('makes the next copy at the next 03:30 Israel time, and a server that was down makes it when it is back', async () => {
    const s = scene('2026-12-10T10:00:00Z');
    await s.tick();
    s.setNow('2026-12-11T01:29:00Z');
    await s.tick();
    expect(s.puts).toHaveLength(1);
    s.setNow('2026-12-11T01:30:00Z');
    await s.tick();
    expect(s.puts).toHaveLength(2);
    s.setNow('2026-12-14T09:00:00Z');
    await s.tick();
    expect(s.puts).toHaveLength(3);
  });

  it('stores no pulse when the copy did not reach the bucket, and says only why, by code', async () => {
    const s = scene('2026-12-10T10:00:00Z');
    s.failWith(
      new BackupError('upload-failed', 'The copy could not be put into the bucket', {
        status: 403,
        s3Code: 'AccessDenied',
      }),
    );
    await expect(s.tick()).resolves.toBeUndefined();

    expect(await readPulse('backup')).toBeNull();
    expect(s.error).toHaveBeenCalledWith(
      { code: 'upload-failed', status: 403, s3Code: 'AccessDenied' },
      expect.any(String),
    );
    expect(JSON.stringify(s.error.mock.calls)).not.toContain(recipient);
  });

  it('keeps an old pulse as it was when a later copy fails', async () => {
    await storePulse('backup', new Date('2026-12-09T01:31:00Z'));
    const s = scene('2026-12-10T10:00:00Z');
    s.failWith(new BackupError('upload-failed', 'x', { status: 500, s3Code: null }));
    await s.tick();
    expect(await readPulse('backup')).toEqual(new Date('2026-12-09T01:31:00Z'));
  });

  it('waits an hour after a failure and then tries the whole copy again, with a pulse once it works', async () => {
    const s = scene('2026-12-10T10:00:00Z');
    s.failWith(new BackupError('upload-failed', 'x', { status: 503, s3Code: 'SlowDown' }));
    await s.tick();
    s.works();
    s.pass(BACKUP_RETRY_AFTER_FAILURE_MS - 1);
    await s.tick();
    expect(s.puts).toHaveLength(0);
    s.pass(1);
    await s.tick();
    expect(s.puts).toHaveLength(1);
    expect(await readPulse('backup')).not.toBeNull();
  });

  it('logs a failure that is not its own by its name alone: a message can carry data', async () => {
    const s = scene('2026-12-10T10:00:00Z');
    const odd = new Error('connection to mongodb://user:SENTINEL-password@host failed');
    odd.name = 'MongoNetworkError';
    s.failWith(odd);
    await s.tick();
    expect(s.error).toHaveBeenCalledWith({ error: 'MongoNetworkError' }, expect.any(String));
    expect(JSON.stringify(s.error.mock.calls).toLowerCase()).not.toContain('sentinel');
  });
});
