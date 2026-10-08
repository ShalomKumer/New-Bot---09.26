import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { DecryptionFailedError } from '../../../platform/crypto/secret-box.js';
import {
  createTestEnv,
  enableTwoFactorFor,
  forgetUsedCodes,
  totpNow,
  useMemoryMongo,
} from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { AccountLockedError } from '../auth.service.js';
import { MAX_FAILED_LOGINS } from '../lockout.js';
import { generateTotpSecret, totpCodeForStep, totpStepAt } from './totp.js';
import {
  createTwoFactorService,
  refusalReason,
  TwoFactorRefusedError,
} from './two-factor.service.js';

useMemoryMongo();

const env = createTestEnv();
const service = createTwoFactorService({ env });

const makeUser = (email = 'admin@example.com') =>
  UserModel.create({ email, displayName: 'Admin', passwordHash: 'x'.repeat(40) });

const state = (id: Types.ObjectId) =>
  UserModel.findById(id).select('+twoFactorLastStep +twoFactorFailedCount +twoFactorLockedUntil');

/** A user with two-factor on, and the secret the "app" holds. */
const makeProtectedUser = async (email?: string) => {
  const user = await makeUser(email);
  const secret = await enableTwoFactorFor(user._id, env);
  return { user, secret };
};

const WRONG = '000000';
/** A code that is certainly not valid now, whatever the clock says. */
const wrongCodeFor = (secret: string): string => {
  const valid = new Set([-1, 0, 1].map((d) => totpNow(secret, d)));
  return valid.has(WRONG) ? '999999' : WRONG;
};

describe('verifyCode', () => {
  it('accepts the right code, spends its step and forgives the count', async () => {
    const { user, secret } = await makeProtectedUser();
    await UserModel.updateOne({ _id: user._id }, { $set: { twoFactorFailedCount: 3 } });

    await service.verifyCode(user._id, totpNow(secret));

    const row = await state(user._id);
    expect(row!.twoFactorLastStep).toBe(totpStepAt(Date.now()));
    expect(row!.twoFactorFailedCount).toBe(0);
    expect(row!.twoFactorLockedUntil).toBeUndefined();
  });

  it('refuses a code that was already used', async () => {
    const { user, secret } = await makeProtectedUser();
    const code = totpNow(secret);
    await service.verifyCode(user._id, code);

    const second = service.verifyCode(user._id, code);

    await expect(second).rejects.toBeInstanceOf(TwoFactorRefusedError);
    await expect(second).rejects.toMatchObject({
      reason: 'replayed',
      code: 'INVALID_TWO_FACTOR_CODE',
    });
  });

  it('refuses a code of an older step than the newest one accepted', async () => {
    const { user, secret } = await makeProtectedUser();
    await service.verifyCode(user._id, totpNow(secret, 1));

    await expect(service.verifyCode(user._id, totpNow(secret, 0))).rejects.toMatchObject({
      reason: 'replayed',
    });
    await expect(service.verifyCode(user._id, totpNow(secret, -1))).rejects.toMatchObject({
      reason: 'replayed',
    });
  });

  it('accepts a newer step after an older one', async () => {
    const { user, secret } = await makeProtectedUser();
    await service.verifyCode(user._id, totpNow(secret, -1));

    await service.verifyCode(user._id, totpNow(secret, 0));

    expect((await state(user._id))!.twoFactorLastStep).toBe(totpStepAt(Date.now()));
  });

  it('refuses a wrong code, counts it, and spends nothing', async () => {
    const { user, secret } = await makeProtectedUser();

    const attempt = service.verifyCode(user._id, wrongCodeFor(secret));

    await expect(attempt).rejects.toMatchObject({
      reason: 'wrong_code',
      attempt: { failedLoginCount: 1, locked: false },
    });
    const row = await state(user._id);
    expect(row!.twoFactorFailedCount).toBe(1);
    expect(row!.twoFactorLastStep).toBeUndefined();
  });

  it('refuses a code made from another secret', async () => {
    const { user } = await makeProtectedUser();
    const stranger = generateTotpSecret();

    await expect(service.verifyCode(user._id, totpNow(stranger))).rejects.toMatchObject({
      reason: 'wrong_code',
    });
  });

  it('locks after the allowance of wrong codes, and then refuses even the right one', async () => {
    const { user, secret } = await makeProtectedUser();
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await expect(service.verifyCode(user._id, wrongCodeFor(secret))).rejects.toBeInstanceOf(
        TwoFactorRefusedError,
      );
    }

    await expect(service.verifyCode(user._id, totpNow(secret))).rejects.toBeInstanceOf(
      AccountLockedError,
    );

    const row = await state(user._id);
    expect(row!.twoFactorFailedCount).toBe(MAX_FAILED_LOGINS);
    expect(row!.twoFactorLastStep).toBeUndefined();
  });

  it('lets the last attempt of the allowance through when it is right, and leaves no lock', async () => {
    const { user, secret } = await makeProtectedUser();
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i += 1) {
      await expect(service.verifyCode(user._id, wrongCodeFor(secret))).rejects.toBeInstanceOf(
        TwoFactorRefusedError,
      );
    }

    await service.verifyCode(user._id, totpNow(secret));

    const row = await state(user._id);
    expect(row!.twoFactorFailedCount).toBe(0);
    expect(row!.twoFactorLockedUntil).toBeUndefined();
  });

  it('checks only the allowance of codes that all arrive at the same moment', async () => {
    const { user, secret } = await makeProtectedUser();
    const wrong = wrongCodeFor(secret);

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => service.verifyCode(user._id, wrong)),
    );

    const reasons = results.map((r) =>
      r.status === 'rejected' ? (refusalReason(r.reason) ?? 'other') : 'accepted',
    );
    expect(reasons.filter((r) => r === 'wrong_code')).toHaveLength(MAX_FAILED_LOGINS);
    expect(reasons.filter((r) => r === 'two_factor_locked')).toHaveLength(20 - MAX_FAILED_LOGINS);
  });

  it('accepts a code once however many requests present it at the same moment', async () => {
    const { user, secret } = await makeProtectedUser();
    const code = totpNow(secret);

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => service.verifyCode(user._id, code)),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results) {
      if (r.status === 'rejected') expect(refusalReason(r.reason)).not.toBeNull();
    }
  });

  it('refuses an account that has two-factor off, and one that does not exist', async () => {
    const user = await makeUser();

    await expect(service.verifyCode(user._id, '123456')).rejects.toBeInstanceOf(
      TwoFactorRefusedError,
    );
    await expect(service.verifyCode(new Types.ObjectId(), '123456')).rejects.toBeInstanceOf(
      AccountLockedError,
    );
  });

  it('refuses a code while the flag is off, even if a secret is still stored', async () => {
    const { user, secret } = await makeProtectedUser();
    await UserModel.updateOne({ _id: user._id }, { $set: { twoFactorEnabled: false } });

    await expect(service.verifyCode(user._id, totpNow(secret))).rejects.toMatchObject({
      reason: 'wrong_code',
    });
    expect((await state(user._id))!.twoFactorLastStep).toBeUndefined();
  });

  it('does not decrypt a secret that was copied onto another account', async () => {
    const { user: owner } = await makeProtectedUser('owner@example.com');
    const thief = await makeUser('thief@example.com');
    const sealed = (await UserModel.findById(owner._id).select('+twoFactorSecret'))!
      .twoFactorSecret;
    await UserModel.updateOne(
      { _id: thief._id },
      { $set: { twoFactorEnabled: true, twoFactorSecret: sealed } },
    );

    await expect(service.verifyCode(thief._id, '123456')).rejects.toBeInstanceOf(
      DecryptionFailedError,
    );
    expect((await state(thief._id))!.twoFactorLastStep).toBeUndefined();
  });

  it('leaves every other account alone', async () => {
    // The other account comes first in the collection: a write that forgot its filter finds it.
    const { user: other, secret: otherSecret } = await makeProtectedUser('other@example.com');
    const { user: mine, secret } = await makeProtectedUser('mine@example.com');
    await service.verifyCode(other._id, totpNow(otherSecret, -1));
    await expect(service.verifyCode(mine._id, wrongCodeFor(secret))).rejects.toBeInstanceOf(
      TwoFactorRefusedError,
    );

    await service.verifyCode(mine._id, totpNow(secret));

    const row = await state(other._id);
    expect(row!.twoFactorLastStep).toBe(totpStepAt(Date.now()) - 1);
    expect(row!.twoFactorFailedCount).toBe(0);
  });

  it('can be used again once the used steps are forgotten', async () => {
    const { user, secret } = await makeProtectedUser();
    await service.verifyCode(user._id, totpNow(secret));
    await forgetUsedCodes(user._id);

    await service.verifyCode(user._id, totpNow(secret));
  });
});

describe('checkSetupCode', () => {
  it('returns the step of a right code and spends nothing', async () => {
    const user = await makeUser();
    const secret = generateTotpSecret();

    const step = await service.checkSetupCode(user._id, secret, totpNow(secret));

    expect(step).toBe(totpStepAt(Date.now()));
    const row = await state(user._id);
    expect(row!.twoFactorLastStep).toBeUndefined();
    // The attempt itself was counted: the caller's own write forgives it.
    expect(row!.twoFactorFailedCount).toBe(1);
  });

  it('refuses a wrong code, and locks after the allowance like any other', async () => {
    const user = await makeUser();
    const secret = generateTotpSecret();

    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await expect(
        service.checkSetupCode(user._id, secret, wrongCodeFor(secret)),
      ).rejects.toBeInstanceOf(TwoFactorRefusedError);
    }

    await expect(
      service.checkSetupCode(user._id, secret, totpCodeForStep(secret, totpStepAt(Date.now()))),
    ).rejects.toBeInstanceOf(AccountLockedError);
  });
});

describe('seal and open', () => {
  it('round-trips for the account it was sealed for, and for no other', () => {
    const owner = new Types.ObjectId();
    const sealed = service.seal(owner, 'JBSWY3DPEHPK3PXP');

    expect(service.open(owner, sealed)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => service.open(new Types.ObjectId(), sealed)).toThrow(DecryptionFailedError);
    expect(JSON.stringify(sealed)).not.toContain('JBSWY3DPEHPK3PXP');
  });
});
