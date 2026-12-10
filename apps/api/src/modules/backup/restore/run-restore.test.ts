import { generateIdentity, identityToRecipient } from 'age-encryption';
import mongoose, { mongo } from 'mongoose';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RefreshSessionModel } from '../../auth/session/refresh-session.model.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { dumpDatabase } from '../dump/dump-database.js';
import { sealCopy } from '../seal/seal-copy.js';
import { streamOfLines } from '../seal/streams.js';
import { runRestore } from './run-restore.js';

useMemoryMongo();

let identity = '';
let recipient = '';
beforeAll(async () => {
  identity = await generateIdentity();
  recipient = await identityToRecipient(identity);
});

const source = (): mongo.Db => {
  const db = mongoose.connection.db;
  if (db === undefined) throw new Error('no database');
  return db;
};
const target = (): mongo.Db => {
  const db = mongoose.connection.useDb('restored_run').db;
  if (db === undefined) throw new Error('no database');
  return db;
};

afterEach(async () => {
  await source()
    .collection('probe_accounts')
    .drop()
    .catch(() => undefined);
  await target().dropDatabase();
});

const sealedSource = async (): Promise<Uint8Array> => {
  await source()
    .collection('probe_accounts')
    .insertMany([{ name: 'a' }, { name: 'b' }]);
  await source()
    .collection(RefreshSessionModel.collection.name)
    .insertMany(['one', 'two', 'three'].map((family) => ({ family, tokenHash: `hash-${family}` })));
  return sealCopy({
    lines: streamOfLines(
      dumpDatabase({ db: source(), now: () => new Date('2026-12-10T01:30:00Z') }),
    ),
    recipient,
  });
};

describe('the whole restore', () => {
  it('loads the data, leaves out the sign-ins, and says what it did in numbers', async () => {
    const sealed = await sealedSource();
    const run = await runRestore({ sealed, identity, db: target() });

    expect(run.header.createdAt).toBe('2026-12-10T01:30:00.000Z');
    expect(run.loaded.probe_accounts).toBe(2);
    expect(run.left[RefreshSessionModel.collection.name]).toBe(3);
    expect(run.inspected.probe_accounts).toBe(2);
    expect(await target().collection('probe_accounts').countDocuments()).toBe(2);
    // A sign-in that was ended after the copy must not come back.
    expect(await target().collection(RefreshSessionModel.collection.name).countDocuments()).toBe(0);
  });

  it('writes nothing when the key is not the right one: the first pass stops it', async () => {
    const sealed = await sealedSource();
    const other = await generateIdentity();
    await expect(runRestore({ sealed, identity: other, db: target() })).rejects.toThrow();
    expect(await target().collection('probe_accounts').countDocuments()).toBe(0);
  });

  it('writes nothing when the copy was changed: the first pass reads it to its end before any write', async () => {
    const sealed = Uint8Array.from(await sealedSource());
    const at = Math.floor(sealed.length * 0.8);
    sealed[at] = (sealed[at] ?? 0) ^ 0x01;
    await expect(runRestore({ sealed, identity, db: target() })).rejects.toThrow();
    expect(await target().collection('probe_accounts').countDocuments()).toBe(0);
  });

  it('refuses a database that holds a document, before it opens the copy at all', async () => {
    const sealed = await sealedSource();
    await target().collection('probe_accounts').insertOne({ name: 'already here' });
    await expect(
      runRestore({ sealed, identity: 'not even a key', db: target() }),
    ).rejects.toMatchObject({
      code: 'target-not-empty',
    });
  });
});
