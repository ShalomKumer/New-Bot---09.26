import { describe, expect, it } from 'vitest';
import { loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import { ConnectionModel } from '../../platform/db/models.js';
import {
  TEST_CREDENTIALS,
  seedBot,
  seedStrategy,
  seedUser,
  testEncryptionKey,
} from '../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../test/helpers.js';
import { checkRestore, exitCodeFor } from './restore-check.js';

useMemoryMongo();

const seedPerson = async () => {
  const user = await seedUser();
  const strategy = await seedStrategy();
  return { userId: user._id, strategyId: strategy._id };
};

describe('checkRestore', () => {
  it('counts what each collection holds', async () => {
    const { userId, strategyId } = await seedPerson();
    await seedBot({ userId, strategyId });

    const { counts } = await checkRestore({ encryptionKey: testEncryptionKey() });

    expect(counts['User']).toBe(1);
    expect(counts['Bot']).toBe(1);
    expect(counts['Connection']).toBe(1);
    expect(counts['Order']).toBe(0);
  });

  it('opens every stored key with the key it was sealed with', async () => {
    const first = await seedPerson();
    const second = await seedPerson();
    await seedBot(first);
    await seedBot(second);

    const { keys } = await checkRestore({ encryptionKey: testEncryptionKey() });

    expect(keys).toEqual({ total: 2, opened: 2, notOpened: 0 });
  });

  it('says that no key opens when the encryption key is another one - the backup and the key do not belong together', async () => {
    const { userId, strategyId } = await seedPerson();
    await seedBot({ userId, strategyId });
    const other = loadEncryptionKey(Buffer.alloc(32, 9).toString('base64'));

    const { keys } = await checkRestore({ encryptionKey: other });

    expect(keys).toEqual({ total: 1, opened: 0, notOpened: 1 });
  });

  it('counts a damaged key as one that does not open, and the rest as they are', async () => {
    const first = await seedPerson();
    const second = await seedPerson();
    await seedBot(first);
    const damaged = await seedBot(second);
    await ConnectionModel.collection.updateOne(
      { _id: damaged._id },
      { $set: { 'account.apiKeyEncrypted.tag': 'AAAAAAAAAAAAAAAAAAAAAA==' } },
    );

    const { keys } = await checkRestore({ encryptionKey: testEncryptionKey() });

    expect(keys).toEqual({ total: 2, opened: 1, notOpened: 1 });
  });

  it('says that no key opens for a key copied from another bot: it was sealed for the bot that held it', async () => {
    const first = await seedPerson();
    const second = await seedPerson();
    const source = await seedBot(first);
    const target = await seedBot(second);
    const stored = await ConnectionModel.collection.findOne({ _id: source._id });
    await ConnectionModel.collection.updateOne(
      { _id: target._id },
      {
        $set: {
          'account.apiKeyEncrypted': (stored?.['account'] as Record<string, unknown>)[
            'apiKeyEncrypted'
          ],
        },
      },
    );

    const { keys } = await checkRestore({ encryptionKey: testEncryptionKey() });

    expect(keys).toEqual({ total: 2, opened: 1, notOpened: 1 });
  });

  it('finds no key in a database that has no bot, and says so with zeros', async () => {
    const { keys } = await checkRestore({ encryptionKey: testEncryptionKey() });

    expect(keys).toEqual({ total: 0, opened: 0, notOpened: 0 });
  });

  it('returns numbers only: no key, no secret, no id and no address is anywhere in the report', async () => {
    const { userId, strategyId } = await seedPerson();
    const bot = await seedBot({ userId, strategyId });

    const report = await checkRestore({ encryptionKey: testEncryptionKey() });
    const text = JSON.stringify(report);

    expect(text).not.toContain(TEST_CREDENTIALS.apiKey);
    expect(text).not.toContain(TEST_CREDENTIALS.apiSecret);
    expect(text).not.toContain(bot._id.toString());
    expect(text).not.toContain(userId.toString());
    expect(text).not.toMatch(/@example\.com/);
    expect(Object.values(report.counts).every((count) => Number.isInteger(count))).toBe(true);
  });
});

describe('exitCodeFor', () => {
  const report = (total: number, opened: number) => ({
    counts: {},
    keys: { total, opened, notOpened: total - opened },
  });

  it('is 0 when every stored key opened', () => {
    expect(exitCodeFor(report(3, 3))).toBe(0);
  });

  it('is 1 when any key did not open, however many did', () => {
    expect(exitCodeFor(report(3, 2))).toBe(1);
    expect(exitCodeFor(report(3, 0))).toBe(1);
  });

  it('is 2 when there is no key at all: nothing was proven, which is not a pass', () => {
    expect(exitCodeFor(report(0, 0))).toBe(2);
  });
});
