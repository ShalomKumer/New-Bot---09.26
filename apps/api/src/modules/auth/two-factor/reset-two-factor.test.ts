import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import {
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  giveBackupCodesTo,
  useMemoryMongo,
  acceptedLegalFlags,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { UserModel } from '../../users/user.model.js';
import { hashPassword } from '../password/password.js';
import { RefreshSessionModel } from '../session/refresh-session.model.js';
import { resetTwoFactor } from './reset-two-factor.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({ env, logger: createTestLogger(env), isDatabaseConnected: () => true });
const PASSWORD = 'correct horse battery staple';
const PASSWORD_HASH = await hashPassword(PASSWORD);

const makeAdmin = (email = 'admin@example.com') =>
  UserModel.create({
    email,
    displayName: 'Admin',
    passwordHash: PASSWORD_HASH,
    emailVerified: true,
    role: 'admin',
    ...acceptedLegalFlags(),
  });

const state = (id: unknown) =>
  UserModel.findById(id).select(
    '+twoFactorSecret +twoFactorPendingSecret +twoFactorPendingUntil +twoFactorLastStep +twoFactorFailedCount +twoFactorLockedUntil +twoFactorBackupCodes',
  );

describe('resetTwoFactor', () => {
  it('turns it off, wipes every trace of the secret and ends every session', async () => {
    const admin = await makeAdmin();
    await enableTwoFactorFor(admin._id, env);
    await giveBackupCodesTo(admin._id, env);
    await UserModel.updateOne(
      { _id: admin._id },
      {
        $set: {
          twoFactorLastStep: 5,
          twoFactorFailedCount: 5,
          twoFactorLockedUntil: new Date(Date.now() + 60_000),
          twoFactorPendingUntil: new Date(),
        },
      },
    );
    await RefreshSessionModel.create({
      userId: admin._id,
      tokenHash: 'a'.repeat(64),
      familyId: 'family-1',
      sessionVersion: 0,
      signedInAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const result = await resetTwoFactor('admin@example.com');

    expect(result).toEqual({ userId: admin.id, wasOn: true });
    const row = await state(admin._id);
    expect(row!.twoFactorEnabled).toBe(false);
    expect(row!.twoFactorSecret).toBeUndefined();
    expect(row!.twoFactorPendingSecret).toBeUndefined();
    expect(row!.twoFactorPendingUntil).toBeUndefined();
    expect(row!.twoFactorLastStep).toBeUndefined();
    expect(row!.twoFactorLockedUntil).toBeUndefined();
    // A code of the old set must not outlive the secret it was a stand-in for.
    expect(row!.twoFactorBackupCodes ?? []).toHaveLength(0);
    expect(row!.twoFactorFailedCount).toBe(0);
    expect(row!.sessionVersion).toBe(1);
    expect(
      await RefreshSessionModel.countDocuments({
        userId: admin._id,
        revokedAt: { $exists: false },
      }),
    ).toBe(0);
    const entry = await AuditLogModel.findOne({ action: 'admin.two_factor_reset' });
    expect(entry!.targetId).toBe(admin.id);
    expect(entry!.metadata).toEqual({ via: 'operator_script', wasOn: true });
  });

  it('lets the admin sign in with the password alone afterwards - and keeps the admin routes closed', async () => {
    const admin = await makeAdmin();
    await enableTwoFactorFor(admin._id, env);
    await resetTwoFactor('admin@example.com');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: PASSWORD });

    expect(login.status).toBe(200);
    expect(login.body.user.twoFactorEnabled).toBe(false);
    const cookie = (login.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0]!)
      .join('; ');
    const bots = await request(app).get('/api/admin/bots').set('Cookie', cookie);
    expect(bots.status).toBe(403);
    expect(bots.body.error.code).toBe('TWO_FACTOR_REQUIRED');
  });

  it('says so when it was already off, and still ends the sessions', async () => {
    const admin = await makeAdmin();

    expect(await resetTwoFactor('admin@example.com')).toEqual({ userId: admin.id, wasOn: false });
    expect((await state(admin._id))!.sessionVersion).toBe(1);
  });

  it('answers null for an address with no account, and writes nothing', async () => {
    await makeAdmin();

    expect(await resetTwoFactor('nobody@example.com')).toBeNull();
    expect(await AuditLogModel.countDocuments({ action: 'admin.two_factor_reset' })).toBe(0);
  });

  it('touches no other account', async () => {
    // The other account comes first in the collection: a write that forgot its filter finds it.
    const other = await makeAdmin('other@example.com');
    await enableTwoFactorFor(other._id, env);
    const mine = await makeAdmin();
    await enableTwoFactorFor(mine._id, env);

    await resetTwoFactor('admin@example.com');

    const row = await state(other._id);
    expect(row!.twoFactorEnabled).toBe(true);
    expect(row!.twoFactorSecret).toBeDefined();
    expect(row!.sessionVersion).toBe(0);
  });
});
