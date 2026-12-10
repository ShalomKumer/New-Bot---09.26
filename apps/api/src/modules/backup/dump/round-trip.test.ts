import { generateIdentity, identityToRecipient } from 'age-encryption';
import mongoose, { mongo } from 'mongoose';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../../test/helpers.js';
import { BackupError } from '../backup.errors.js';
import { collectionsToCopy, dumpDatabase } from './dump-database.js';
import { assertTargetEmpty, inspectCopy, restoreDatabase } from '../restore/restore-database.js';
import { openCopy, sealCopy } from '../seal/seal-copy.js';
import { linesOf, streamOfBytes, streamOfChunks, lineBytes } from '../seal/streams.js';

const { BSON } = mongo;

useMemoryMongo();

/** The two pair of keys of a test: the public half goes to the seal, the private half opens. Made fresh, nothing is kept. */
let identity = '';
let recipient = '';
beforeAll(async () => {
  identity = await generateIdentity();
  recipient = await identityToRecipient(identity);
});

const SOURCE = ['probe_people', 'probe_orders', 'probe_no_model', 'probe_empty'] as const;
const NOW = new Date('2026-12-10T01:30:00.000Z');

const source = (): mongo.Db => {
  const db = mongoose.connection.db;
  if (db === undefined) throw new Error('no database');
  return db;
};
/** A collection of the test database whose documents carry any kind of `_id` (the driver's default type wants an ObjectId). */
type Row = { _id: string | number | mongo.ObjectId; [field: string]: unknown };
const rows = (db: mongo.Db, name: string): mongo.Collection<Row> => db.collection<Row>(name);

const target = (): mongo.Db => {
  const db = mongoose.connection.useDb('restored_copy').db;
  if (db === undefined) throw new Error('no database');
  return db;
};

afterEach(async () => {
  for (const name of SOURCE)
    await source()
      .collection(name)
      .drop()
      .catch(() => undefined);
  await target().dropDatabase();
});

/** Documents with every kind of value a copy has to keep exactly: a 64-bit integer past 2^53, a Decimal128, a Binary, a Date, a Double of a whole number. */
const seed = async (): Promise<void> => {
  const id = new BSON.ObjectId();
  await source()
    .collection('probe_people')
    .insertMany([
      {
        _id: id,
        uid: BSON.Long.fromString('1234567890123456789'),
        balance: BSON.Decimal128.fromString('12345678901234567890.123456789'),
        sealed: new BSON.Binary(Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255]), 0),
        at: new Date('2026-12-09T12:34:56.789Z'),
        whole: new BSON.Double(5),
        small: new BSON.Int32(7),
        none: null,
        name: 'שלום "quoted" \\ \n new line',
        nested: { list: [1, 'two', { three: BSON.Long.fromString('9007199254740993') }] },
      },
      { _id: new BSON.ObjectId(), name: 'second' },
    ]);
  await rows(source(), 'probe_orders').insertMany(
    Array.from({ length: 1_234 }, (_, i) => ({ _id: i, ref: id, n: i })),
  );
  await rows(source(), 'probe_no_model').insertOne({
    _id: 'x',
    plain: 'a collection no model knows',
  });
  await source().createCollection('probe_empty');
};

const linesToStream = (lines: AsyncIterable<string>): ReadableStream<Uint8Array> =>
  streamOfChunks(
    (async function* () {
      for await (const line of lines) yield lineBytes(line);
    })(),
  );

const sealedCopy = async (): Promise<Uint8Array> =>
  sealCopy({ lines: linesToStream(dumpDatabase({ db: source(), now: () => NOW })), recipient });

const openedLines = async (sealed: Uint8Array, key = identity): Promise<AsyncGenerator<string>> =>
  linesOf(await openCopy({ sealed, identity: key }));

const documentsOf = (db: mongo.Db, name: string): Promise<mongo.Document[]> =>
  db
    .collection(name)
    .find({}, { sort: { _id: 1 }, promoteValues: false })
    .toArray();

describe('a copy of the database, sealed and opened', () => {
  it('copies every collection, the ones no model knows and the empty ones too, and not the system ones', async () => {
    await seed();
    const names = await collectionsToCopy(source());
    for (const name of SOURCE) expect(names).toContain(name);
    expect(names.some((name) => name.startsWith('system.'))).toBe(false);
  });

  it('gives back every document byte for byte: 64-bit integers, Decimal128, Binary, Date, doubles of whole numbers, text', async () => {
    await seed();
    const sealed = await sealedCopy();
    const report = await restoreDatabase({
      lines: await openedLines(sealed),
      db: target(),
      leave: new Set(),
    });

    expect(report.header).toMatchObject({
      format: 'skm-backup',
      version: 1,
      createdAt: NOW.toISOString(),
    });
    expect(report.loaded).toEqual({ probe_people: 2, probe_orders: 1_234, probe_no_model: 1 });
    for (const name of ['probe_people', 'probe_orders', 'probe_no_model']) {
      const before = await documentsOf(source(), name);
      const after = await documentsOf(target(), name);
      expect(after).toHaveLength(before.length);
      before.forEach((doc, i) => {
        expect(
          Buffer.from(BSON.serialize(after[i] as mongo.Document)).equals(
            Buffer.from(BSON.serialize(doc)),
          ),
        ).toBe(true);
      });
    }
    // The values that plain JSON would have damaged are still what they were.
    const [first] = await documentsOf(target(), 'probe_people');
    const person = first as mongo.Document;
    expect(BSON.Long.isLong(person.uid) && String(person.uid)).toBe('1234567890123456789');
    expect(String(person.balance)).toBe('12345678901234567890.123456789');
    expect(person.whole).toBeInstanceOf(BSON.Double);
    expect(person.name).toBe('שלום "quoted" \\ \n new line');
  });

  it('is sealed: no plain text of the data in it, and it is an age file', async () => {
    await seed();
    const sealed = await sealedCopy();
    const text = Buffer.from(sealed).toString('latin1');
    expect(text.startsWith('age-encryption.org/v1')).toBe(true);
    for (const plain of ['probe_people', 'second', 'skm-backup', 'a collection no model knows']) {
      expect(text).not.toContain(plain);
    }
  });

  it('does not open with another key', async () => {
    await seed();
    const sealed = await sealedCopy();
    const other = await generateIdentity();
    await expect(
      (async () => {
        for await (const line of await openedLines(sealed, other)) void line;
      })(),
    ).rejects.toThrow();
  });

  it('does not open when a byte of it was changed, or when its end was cut off', async () => {
    await seed();
    const sealed = await sealedCopy();
    const changed = Uint8Array.from(sealed);
    const middle = Math.floor(changed.length * 0.6);
    changed[middle] = (changed[middle] ?? 0) ^ 0x01;
    const cut = sealed.slice(0, sealed.length - 40);
    for (const damaged of [changed, cut]) {
      await expect(
        (async () => {
          for await (const line of await openedLines(damaged)) void line;
        })(),
      ).rejects.toThrow();
    }
  });
});

describe('loading a copy', () => {
  it('refuses a database that already holds a document, and writes nothing into it', async () => {
    await seed();
    const sealed = await sealedCopy();
    await rows(target(), 'probe_people').insertOne({ _id: 'already here' });
    const error = await restoreDatabase({
      lines: await openedLines(sealed),
      db: target(),
      leave: new Set(),
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackupError);
    expect((error as BackupError).code).toBe('target-not-empty');
    expect(await target().collection('probe_orders').countDocuments()).toBe(0);
  });

  it('accepts a database whose collections exist and are empty', async () => {
    await target().createCollection('probe_people');
    await expect(assertTargetEmpty(target())).resolves.toBeUndefined();
  });

  it('counts the collections it was told to leave out and does not write them', async () => {
    await seed();
    const sealed = await sealedCopy();
    const report = await restoreDatabase({
      lines: await openedLines(sealed),
      db: target(),
      leave: new Set(['probe_orders']),
    });
    expect(report.left).toEqual({ probe_orders: 1_234 });
    expect(report.loaded).toEqual({ probe_people: 2, probe_no_model: 1 });
    expect(await target().collection('probe_orders').countDocuments()).toBe(0);
  });

  it('finds a copy that ends before its last line, before it writes anything', async () => {
    await seed();
    const all: string[] = [];
    for await (const line of dumpDatabase({ db: source(), now: () => NOW })) all.push(line);
    const withoutEnd = all.slice(0, -1);
    const inspect = inspectCopy(
      (async function* () {
        await Promise.resolve();
        yield* withoutEnd;
      })(),
    );
    await expect(inspect).rejects.toMatchObject({ code: 'truncated' });
    const load = restoreDatabase({
      lines: (async function* () {
        await Promise.resolve();
        yield* withoutEnd;
      })(),
      db: target(),
      leave: new Set(),
    });
    await expect(load).rejects.toMatchObject({ code: 'truncated' });
  });

  it('finds a copy whose last line counts other numbers than it holds', async () => {
    await seed();
    const all: string[] = [];
    for await (const line of dumpDatabase({ db: source(), now: () => NOW })) all.push(line);
    const altered = [
      ...all.slice(0, -1),
      '{"end":true,"counts":{"probe_people":3,"probe_orders":1234,"probe_no_model":1,"probe_empty":0}}',
    ];
    await expect(
      inspectCopy(
        (async function* () {
          await Promise.resolve();
          yield* altered;
        })(),
      ),
    ).rejects.toMatchObject({ code: 'counts-differ' });
  });

  it('refuses a document before the first line, and a second first line', async () => {
    const doc = '{"c":"probe_people","d":{"_id":"a"}}';
    const header =
      '{"format":"skm-backup","version":1,"createdAt":"2026-12-10T01:30:00.000Z","database":"d"}';
    await expect(
      inspectCopy(
        (async function* () {
          await Promise.resolve();
          yield doc;
        })(),
      ),
    ).rejects.toMatchObject({ code: 'unknown-format' });
    await expect(
      inspectCopy(
        (async function* () {
          await Promise.resolve();
          yield header;
          yield header;
        })(),
      ),
    ).rejects.toMatchObject({ code: 'bad-line' });
  });

  it('can be read twice from the same sealed bytes: a first pass to check, a second to load', async () => {
    await seed();
    const sealed = await sealedCopy();
    const inspected = await inspectCopy(await openedLines(sealed));
    expect(inspected.counts).toEqual({ probe_people: 2, probe_orders: 1_234, probe_no_model: 1 });
    const loaded = await restoreDatabase({
      lines: await openedLines(sealed),
      db: target(),
      leave: new Set(),
    });
    expect(loaded.loaded).toEqual(inspected.counts);
  });
});

describe('the sealed bytes as a stream', () => {
  it('open the same from a stream of one piece as the restore script gives them', async () => {
    const sealed = await sealCopy({ lines: streamOfBytes(lineBytes('{"hello":1}')), recipient });
    const opened = await openCopy({ sealed, identity });
    const lines: string[] = [];
    for await (const line of linesOf(opened)) lines.push(line);
    expect(lines).toEqual(['{"hello":1}']);
  });
});
