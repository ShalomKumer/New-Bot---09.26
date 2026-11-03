import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import {
  claimPasswordAttempt,
  claimTwoFactorAttempt,
  clearFailedPasswords,
  LOCKOUT_MINUTES,
  MAX_FAILED_LOGINS,
} from './lockout.js';

useMemoryMongo();

const makeUser = (email = 'shalom@example.com') =>
  UserModel.create({ email, displayName: 'Shalom', passwordHash: 'x'.repeat(40) });

const stored = (id: Types.ObjectId) =>
  UserModel.findById(id).select('+failedLoginCount +lockedUntil');

/** Claims the allowance down to the last attempt before the limit. */
const claimUpToTheLimit = async (id: Types.ObjectId): Promise<void> => {
  for (let i = 0; i < MAX_FAILED_LOGINS - 1; i += 1) {
    expect(await claimPasswordAttempt(id)).not.toBeNull();
  }
};

describe('claimPasswordAttempt', () => {
  it('counts the attempt and locks nothing before the limit', async () => {
    const user = await makeUser();

    const first = await claimPasswordAttempt(user._id);

    expect(first).toEqual({ failedLoginCount: 1, locked: false });
    const row = await stored(user._id);
    expect(row!.failedLoginCount).toBe(1);
    expect(row!.lockedUntil).toBeUndefined();
  });

  it('does not write an empty lock while the count is below the limit', async () => {
    const user = await makeUser();

    await claimUpToTheLimit(user._id);

    const raw = await UserModel.collection.findOne({ _id: user._id });
    expect(raw).not.toHaveProperty('lockedUntil');
  });

  it(`locks in the same write that counts attempt number ${String(MAX_FAILED_LOGINS)}`, async () => {
    const user = await makeUser();
    await claimUpToTheLimit(user._id);
    const before = Date.now();

    const last = await claimPasswordAttempt(user._id);

    // That attempt is still allowed to be checked: it is the last one of the allowance.
    expect(last).toEqual({ failedLoginCount: MAX_FAILED_LOGINS, locked: true });
    const row = await stored(user._id);
    expect(row!.failedLoginCount).toBe(MAX_FAILED_LOGINS);
    expect(row!.lockedUntil).toBeInstanceOf(Date);
    const lockedFor = row!.lockedUntil!.getTime() - before;
    expect(lockedFor).toBeGreaterThan((LOCKOUT_MINUTES * 60 - 5) * 1000);
    expect(lockedFor).toBeLessThanOrEqual(LOCKOUT_MINUTES * 60 * 1000 + 1000);
  });

  it('refuses a locked account and counts nothing', async () => {
    const user = await makeUser();
    await claimUpToTheLimit(user._id);
    await claimPasswordAttempt(user._id);
    const lockedUntil = (await stored(user._id))!.lockedUntil;

    expect(await claimPasswordAttempt(user._id)).toBeNull();
    expect(await claimPasswordAttempt(user._id)).toBeNull();

    const row = await stored(user._id);
    expect(row!.failedLoginCount).toBe(MAX_FAILED_LOGINS);
    expect(row!.lockedUntil).toEqual(lockedUntil);
  });

  it('holds until the moment the lock ends, and not at it', async () => {
    const user = await makeUser();
    const now = new Date('2026-10-08T12:00:00Z');
    await UserModel.updateOne(
      { _id: user._id },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS, lockedUntil: new Date(now.getTime() + 1) } },
    );

    expect(await claimPasswordAttempt(user._id, now)).toBeNull();
    expect(await claimPasswordAttempt(user._id, new Date(now.getTime() + 1))).not.toBeNull();
  });

  it('locks again on the first wrong guess after a lock has run out', async () => {
    const user = await makeUser();
    await UserModel.updateOne(
      { _id: user._id },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS, lockedUntil: new Date(Date.now() - 1000) } },
    );

    const attempt = await claimPasswordAttempt(user._id);

    expect(attempt).toEqual({ failedLoginCount: MAX_FAILED_LOGINS + 1, locked: true });
    expect((await stored(user._id))!.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });

  it('starts from zero for an account written before the counter existed', async () => {
    const user = await makeUser();
    await UserModel.collection.updateOne(
      { _id: user._id },
      { $unset: { failedLoginCount: 1, lockedUntil: 1 } },
    );

    expect(await claimPasswordAttempt(user._id)).toEqual({ failedLoginCount: 1, locked: false });
  });

  it('accepts an account whose lock is an explicit null', async () => {
    const user = await makeUser();
    await UserModel.collection.updateOne({ _id: user._id }, { $set: { lockedUntil: null } });

    expect(await claimPasswordAttempt(user._id)).toEqual({ failedLoginCount: 1, locked: false });
  });

  it('answers null for an account that does not exist', async () => {
    expect(await claimPasswordAttempt(new Types.ObjectId())).toBeNull();
  });

  it('leaves every other account alone', async () => {
    // The other account is the FIRST one in the collection: a write that forgot its filter finds it.
    const other = await makeUser('other@example.com');
    const mine = await makeUser();

    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) await claimPasswordAttempt(mine._id);

    const row = await stored(other._id);
    expect(row!.failedLoginCount).toBe(0);
    expect(row!.lockedUntil).toBeUndefined();
    expect(await claimPasswordAttempt(other._id)).toEqual({ failedLoginCount: 1, locked: false });
  });

  it('gives each of the claims made at the same moment its own number', async () => {
    const user = await makeUser();

    const results = await Promise.all(
      Array.from({ length: 20 }, () => claimPasswordAttempt(user._id)),
    );

    const claimed = results.filter((r) => r !== null);
    // Exactly the allowance gets through, each with a different count; the rest are refused.
    const counts = claimed.map((r) => r.failedLoginCount).sort((a, b) => a - b);
    expect(counts).toEqual(Array.from({ length: MAX_FAILED_LOGINS }, (_unused, i) => i + 1));
    expect(claimed.filter((r) => r.locked)).toHaveLength(1);
    expect(results.filter((r) => r === null)).toHaveLength(20 - MAX_FAILED_LOGINS);
    expect((await stored(user._id))!.failedLoginCount).toBe(MAX_FAILED_LOGINS);
  });
});

describe('clearFailedPasswords', () => {
  it('forgives the count and lifts the lock', async () => {
    const user = await makeUser();
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) await claimPasswordAttempt(user._id);
    expect(await claimPasswordAttempt(user._id)).toBeNull();

    await clearFailedPasswords(user._id);

    const row = await stored(user._id);
    expect(row!.failedLoginCount).toBe(0);
    expect(row!.lockedUntil).toBeUndefined();
    expect(await claimPasswordAttempt(user._id)).toEqual({ failedLoginCount: 1, locked: false });
  });

  it('leaves every other account alone', async () => {
    // The other account is the FIRST one in the collection: a write that forgot its filter finds it.
    const other = await makeUser('other@example.com');
    const mine = await makeUser();
    await claimPasswordAttempt(other._id);

    await clearFailedPasswords(mine._id);

    expect((await stored(other._id))!.failedLoginCount).toBe(1);
  });
});

describe('claimTwoFactorAttempt', () => {
  const storedCodeLock = (id: Types.ObjectId) =>
    UserModel.findById(id).select('+twoFactorFailedCount +twoFactorLockedUntil');

  it('counts the attempt and locks in the same write that reaches the limit', async () => {
    const user = await makeUser();

    for (let i = 1; i < MAX_FAILED_LOGINS; i += 1) {
      expect(await claimTwoFactorAttempt(user._id)).toEqual({
        failedLoginCount: i,
        locked: false,
      });
    }
    const last = await claimTwoFactorAttempt(user._id);

    expect(last).toEqual({ failedLoginCount: MAX_FAILED_LOGINS, locked: true });
    const row = await storedCodeLock(user._id);
    expect(row!.twoFactorFailedCount).toBe(MAX_FAILED_LOGINS);
    expect(row!.twoFactorLockedUntil!.getTime()).toBeGreaterThan(
      Date.now() + (LOCKOUT_MINUTES * 60 - 5) * 1000,
    );
    expect(await claimTwoFactorAttempt(user._id)).toBeNull();
  });

  it('is a lock of its own: wrong codes do not lock the password, wrong passwords not the code', async () => {
    const user = await makeUser();

    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) await claimTwoFactorAttempt(user._id);
    expect(await claimTwoFactorAttempt(user._id)).toBeNull();
    // The password still has its whole allowance.
    expect(await claimPasswordAttempt(user._id)).toEqual({ failedLoginCount: 1, locked: false });

    const other = await makeUser('other@example.com');
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) await claimPasswordAttempt(other._id);
    expect(await claimPasswordAttempt(other._id)).toBeNull();
    expect(await claimTwoFactorAttempt(other._id)).toEqual({ failedLoginCount: 1, locked: false });
  });

  it('does not reset the count when the lock runs out: one guess per lock, not five', async () => {
    const user = await makeUser();
    await UserModel.updateOne(
      { _id: user._id },
      {
        $set: {
          twoFactorFailedCount: MAX_FAILED_LOGINS,
          twoFactorLockedUntil: new Date(Date.now() - 1000),
        },
      },
    );

    const attempt = await claimTwoFactorAttempt(user._id);

    expect(attempt).toEqual({ failedLoginCount: MAX_FAILED_LOGINS + 1, locked: true });
    expect(await claimTwoFactorAttempt(user._id)).toBeNull();
  });

  it('gives each of the claims made at the same moment its own number', async () => {
    const user = await makeUser();

    const results = await Promise.all(
      Array.from({ length: 20 }, () => claimTwoFactorAttempt(user._id)),
    );

    const claimed = results.filter((r) => r !== null);
    const counts = claimed.map((r) => r.failedLoginCount).sort((a, b) => a - b);
    expect(counts).toEqual(Array.from({ length: MAX_FAILED_LOGINS }, (_unused, i) => i + 1));
    expect(results.filter((r) => r === null)).toHaveLength(20 - MAX_FAILED_LOGINS);
  });

  it('leaves every other account alone', async () => {
    const other = await makeUser('other@example.com');
    const mine = await makeUser();

    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) await claimTwoFactorAttempt(mine._id);

    expect((await storedCodeLock(other._id))!.twoFactorFailedCount).toBe(0);
    expect(await claimTwoFactorAttempt(other._id)).toEqual({ failedLoginCount: 1, locked: false });
  });

  it('answers null for an account that does not exist', async () => {
    expect(await claimTwoFactorAttempt(new Types.ObjectId())).toBeNull();
  });
});
