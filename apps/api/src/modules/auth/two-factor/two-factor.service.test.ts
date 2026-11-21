import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { DecryptionFailedError } from '../../../platform/crypto/secret-box.js';
import { createLetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  giveBackupCodesTo,
  enableTwoFactorFor,
  forgetUsedCodes,
  totpNow,
  useMemoryMongo,
} from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { AccountLockedError } from '../auth.service.js';
import { MAX_FAILED_LOGINS } from '../password/lockout.js';
import { generateTotpSecret, totpCodeForStep, totpStepAt } from './totp.js';
import {
  createTwoFactorService,
  refusalReason,
  TwoFactorRefusedError,
} from './two-factor.service.js';

useMemoryMongo();

const env = createTestEnv();
const mailer = createMemoryMailer();
const service = createTwoFactorService({
  env,
  logger: createTestLogger(env),
  mailer: createLetterMailer({ mailer, webAppUrl: env.WEB_APP_URL }),
});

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

/**
 * One reading of the clock for a whole test: the codes, the moment the service checks them at and the step the test
 * expects all come from it, so a 30-second step turning over mid-test cannot move the expectation by one.
 */
const atOneMoment = () => {
  const now = new Date();
  const step = totpStepAt(now.getTime());
  return {
    now,
    step,
    codeFor: (secret: string, stepsAway = 0): string => totpCodeForStep(secret, step + stepsAway),
  };
};

const WRONG = '000000';
/** A code that is certainly not valid at the moment `codeFor` reads (a test with its own moment passes its own). */
const wrongCodeFor = (secret: string, codeFor = atOneMoment().codeFor): string => {
  const valid = new Set([-1, 0, 1].map((d) => codeFor(secret, d)));
  return valid.has(WRONG) ? '999999' : WRONG;
};

describe('verifyCode', () => {
  it('accepts the right code, spends its step and forgives the count', async () => {
    const { user, secret } = await makeProtectedUser();
    await UserModel.updateOne({ _id: user._id }, { $set: { twoFactorFailedCount: 3 } });
    const { now, step, codeFor } = atOneMoment();

    await service.verifyCode(user._id, codeFor(secret), now);

    const row = await state(user._id);
    expect(row!.twoFactorLastStep).toBe(step);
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
    const { now, codeFor } = atOneMoment();
    await service.verifyCode(user._id, codeFor(secret, 1), now);

    await expect(service.verifyCode(user._id, codeFor(secret, 0), now)).rejects.toMatchObject({
      reason: 'replayed',
    });
    await expect(service.verifyCode(user._id, codeFor(secret, -1), now)).rejects.toMatchObject({
      reason: 'replayed',
    });
  });

  it('accepts a newer step after an older one', async () => {
    const { user, secret } = await makeProtectedUser();
    const { now, step, codeFor } = atOneMoment();
    await service.verifyCode(user._id, codeFor(secret, -1), now);

    await service.verifyCode(user._id, codeFor(secret, 0), now);

    expect((await state(user._id))!.twoFactorLastStep).toBe(step);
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
    const { now, step, codeFor } = atOneMoment();
    await service.verifyCode(other._id, codeFor(otherSecret, -1), now);
    await expect(
      service.verifyCode(mine._id, wrongCodeFor(secret, codeFor), now),
    ).rejects.toBeInstanceOf(TwoFactorRefusedError);

    await service.verifyCode(mine._id, codeFor(secret), now);

    const row = await state(other._id);
    expect(row!.twoFactorLastStep).toBe(step - 1);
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
    const { now, step, codeFor } = atOneMoment();

    const returned = await service.checkSetupCode(user._id, secret, codeFor(secret), now);

    expect(returned).toBe(step);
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

describe('verifyCode with a backup code', () => {
  const withCodes = async (email?: string) => {
    const { user, secret } = await makeProtectedUser(email);
    const codes = await giveBackupCodesTo(user._id, env);
    return { user, secret, codes };
  };
  const remaining = async (id: Types.ObjectId) =>
    (await UserModel.findById(id).select('+twoFactorBackupCodes'))?.twoFactorBackupCodes ?? [];

  it('accepts a right code, spends exactly that one and says how many are left', async () => {
    const { user, codes } = await withCodes();
    const result = await service.verifyCode(user._id, codes[0]!);
    expect(result).toEqual({ backupCodesLeft: 9 });
    expect(await remaining(user._id)).toHaveLength(9);
  });

  it('takes any way of typing it: capitals, spaces, no dash', async () => {
    const { user, codes } = await withCodes();
    await service.verifyCode(user._id, codes[0]!.toUpperCase());
    await service.verifyCode(user._id, codes[1]!.replace('-', ' '));
    await service.verifyCode(user._id, codes[2]!.replace('-', ''));
    expect(await remaining(user._id)).toHaveLength(7);
  });

  it('is good once: the second use is refused', async () => {
    const { user, codes } = await withCodes();
    await service.verifyCode(user._id, codes[0]!);
    await expect(service.verifyCode(user._id, codes[0]!)).rejects.toBeInstanceOf(
      TwoFactorRefusedError,
    );
  });

  it('gives exactly one success to parallel uses of the same code', async () => {
    const { user, codes } = await withCodes();
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => service.verifyCode(user._id, codes[0]!)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await remaining(user._id)).toHaveLength(9);
  });

  it('refuses a wrong code and counts it on the code lock', async () => {
    const { user } = await withCodes();
    await expect(service.verifyCode(user._id, 'aaaaa-bbbbb')).rejects.toMatchObject({
      code: 'INVALID_TWO_FACTOR_CODE',
    });
    expect((await state(user._id))?.twoFactorFailedCount).toBe(1);
  });

  it('counts a code that cannot exist on the lock, without looking anything up', async () => {
    const { user } = await withCodes();
    await expect(service.verifyCode(user._id, 'nope!')).rejects.toBeInstanceOf(
      TwoFactorRefusedError,
    );
    expect((await state(user._id))?.twoFactorFailedCount).toBe(1);
  });

  it("refuses another account's code", async () => {
    const mine = await withCodes('mine@example.com');
    const theirs = await withCodes('theirs@example.com');
    await expect(service.verifyCode(mine.user._id, theirs.codes[0]!)).rejects.toBeInstanceOf(
      TwoFactorRefusedError,
    );
    expect(await remaining(theirs.user._id)).toHaveLength(10);
  });

  it("does not honour another account's hash copied into this account's list", async () => {
    const mine = await withCodes('mine@example.com');
    const theirs = await withCodes('theirs@example.com');
    const theirHash = (await UserModel.findById(theirs.user._id).select('+twoFactorBackupCodes'))!
      .twoFactorBackupCodes![0]!;
    await UserModel.updateOne(
      { _id: mine.user._id },
      { $push: { twoFactorBackupCodes: theirHash } },
    );

    // Their code hashes to a value bound to THEIR id: under mine it is a different value.
    await expect(service.verifyCode(mine.user._id, theirs.codes[0]!)).rejects.toBeInstanceOf(
      TwoFactorRefusedError,
    );
  });

  it('is locked out like the app code: five wrong tries close even a right code', async () => {
    const { user, codes } = await withCodes();
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await expect(service.verifyCode(user._id, 'aaaaa-bbbbb')).rejects.toBeInstanceOf(
        TwoFactorRefusedError,
      );
    }
    await expect(service.verifyCode(user._id, codes[0]!)).rejects.toBeInstanceOf(
      AccountLockedError,
    );
    expect(await remaining(user._id)).toHaveLength(10);
  });

  it('forgives the count on a right code', async () => {
    const { user, codes } = await withCodes();
    await UserModel.updateOne({ _id: user._id }, { $set: { twoFactorFailedCount: 3 } });
    await service.verifyCode(user._id, codes[0]!);
    expect((await state(user._id))?.twoFactorFailedCount).toBe(0);
  });

  it('does not work for an account that has two-factor off', async () => {
    const { user, codes } = await withCodes();
    await UserModel.updateOne({ _id: user._id }, { $set: { twoFactorEnabled: false } });
    await expect(service.verifyCode(user._id, codes[0]!)).rejects.toBeInstanceOf(
      TwoFactorRefusedError,
    );
  });

  it('emails the owner how many are left, without the code', async () => {
    const { user, codes } = await withCodes();
    mailer.clear();
    await service.verifyCode(user._id, codes[0]!);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    const mail = mailer.sent[0]!;
    expect(mail.to).toBe('admin@example.com');
    expect(mail.text).toContain('נשארו 9');
    expect(mail.text + mail.html).not.toContain(codes[0]!);
  });

  it('still succeeds when the mail cannot be sent', async () => {
    const { user, codes } = await withCodes();
    mailer.failWith(new Error('smtp down'));
    await expect(service.verifyCode(user._id, codes[0]!)).resolves.toEqual({ backupCodesLeft: 9 });
    mailer.failWith(null);
  });

  it('keeps an app code working beside the backup codes', async () => {
    const { user, secret } = await withCodes();
    await expect(service.verifyCode(user._id, totpNow(secret))).resolves.toEqual({
      backupCodesLeft: null,
    });
  });
});
