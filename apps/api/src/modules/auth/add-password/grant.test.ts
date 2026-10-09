import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../../../platform/crypto/random-token.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import {
  ADD_PASSWORD_GRANT_TTL_SECONDS,
  createAddPasswordGrant,
  findAddPasswordGrant,
  spendAddPasswordGrant,
} from './grant.js';
import { AddPasswordGrantModel } from './grant.model.js';

useMemoryMongo();

const user = () => ({ _id: new Types.ObjectId(), sessionVersion: 3 });

describe('createAddPasswordGrant', () => {
  it('stores only the hash of a 43-character token, bound to the account and its version', async () => {
    const account = user();

    const token = await createAddPasswordGrant(account);

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = (await AddPasswordGrantModel.findOne({ userId: account._id }))!;
    expect(stored.tokenHash).toBe(sha256Hex(token));
    expect(JSON.stringify(stored.toObject())).not.toContain(token);
    expect(stored.sessionVersion).toBe(3);
    expect(stored.usedAt).toBeUndefined();
    const lifetime = stored.expiresAt.getTime() - Date.now();
    expect(lifetime).toBeGreaterThan((ADD_PASSWORD_GRANT_TTL_SECONDS - 5) * 1000);
    expect(lifetime).toBeLessThanOrEqual(ADD_PASSWORD_GRANT_TTL_SECONDS * 1000);
  });

  it('makes a different token every time', async () => {
    const account = user();
    expect(await createAddPasswordGrant(account)).not.toBe(await createAddPasswordGrant(account));
  });

  it('retires the grants an earlier trip left behind: the newest proof is the only one', async () => {
    const account = user();
    const other = user();
    const first = await createAddPasswordGrant(account);
    const othersGrant = await createAddPasswordGrant(other);

    const second = await createAddPasswordGrant(account);

    expect(await findAddPasswordGrant(first)).toBeNull();
    expect(await findAddPasswordGrant(second)).not.toBeNull();
    expect(await AddPasswordGrantModel.countDocuments({ userId: account._id })).toBe(1);
    // Another account's grant is not touched.
    expect(await findAddPasswordGrant(othersGrant)).not.toBeNull();
  });
});

describe('findAddPasswordGrant', () => {
  it('finds the grant a token names', async () => {
    const account = user();
    const token = await createAddPasswordGrant(account);

    expect((await findAddPasswordGrant(token))?.userId.toString()).toBe(account._id.toString());
  });

  it.each([
    ['nothing', undefined],
    ['an empty string', ''],
    ['a short string', 'abc'],
    ['an unknown token of the right shape', 'A'.repeat(43)],
    ['a token with a forbidden character', `${'A'.repeat(42)}!`],
    ['a token that is too long', 'A'.repeat(44)],
  ])('finds nothing for %s', async (_name, token) => {
    await createAddPasswordGrant(user());
    expect(await findAddPasswordGrant(token)).toBeNull();
  });
});

describe('spendAddPasswordGrant', () => {
  it('spends a live grant once, and only once', async () => {
    const token = await createAddPasswordGrant(user());
    const grant = (await findAddPasswordGrant(token))!;

    expect(await spendAddPasswordGrant(grant._id, new Date())).toBe(true);
    expect(await spendAddPasswordGrant(grant._id, new Date())).toBe(false);
    expect((await AddPasswordGrantModel.findById(grant._id))!.usedAt).toBeInstanceOf(Date);
  });

  it('lets exactly one of several parallel spends through', async () => {
    const token = await createAddPasswordGrant(user());
    const grant = (await findAddPasswordGrant(token))!;

    const results = await Promise.all(
      Array.from({ length: 8 }, () => spendAddPasswordGrant(grant._id, new Date())),
    );

    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('refuses a grant that has expired', async () => {
    const token = await createAddPasswordGrant(user());
    const grant = (await findAddPasswordGrant(token))!;

    const later = new Date(grant.expiresAt.getTime() + 1);

    expect(await spendAddPasswordGrant(grant._id, later)).toBe(false);
    expect((await AddPasswordGrantModel.findById(grant._id))!.usedAt).toBeUndefined();
  });

  it('refuses a grant that does not exist', async () => {
    expect(await spendAddPasswordGrant(new Types.ObjectId(), new Date())).toBe(false);
  });
});
