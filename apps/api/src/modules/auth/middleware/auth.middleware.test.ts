import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { createErrorHandler } from '../../../platform/http/error-handler.js';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { createRequireAuth, requireRole } from './auth.middleware.js';
import { ACCESS_COOKIE } from '../session/cookies.js';
import { RefreshSessionModel } from '../session/refresh-session.model.js';
import { createAccessTokenSigner } from '../session/tokens.js';

useMemoryMongo();

const env = createTestEnv();
const signer = createAccessTokenSigner(env.JWT_SECRET);

/** A tiny app with one route per guard, to test the middleware in isolation. */
const app = express();
app.use(cookieParser());
app.get('/user-only', createRequireAuth(env), (req, res) => res.json({ id: req.user?.id }));
app.get('/admin-only', createRequireAuth(env), requireRole('admin'), (_req, res) =>
  res.json({ ok: true }),
);
app.get('/role-without-auth', requireRole('admin'), (_req, res) => res.json({ ok: true }));
app.get('/any-role', createRequireAuth(env), requireRole('user', 'admin'), (_req, res) =>
  res.json({ ok: true }),
);
app.use(createErrorHandler(createTestLogger(env)));

const makeUser = (role: 'user' | 'admin', twoFactorEnabled = false) =>
  UserModel.create({
    email: `${role}@example.com`,
    displayName: role,
    passwordHash: '$argon2id$fake',
    role,
    twoFactorEnabled,
  });

/** A sign-in that is under way: the refresh row an access token's `fid` points to. */
const startSignIn = async (userId: Types.ObjectId, overrides: Record<string, unknown> = {}) => {
  const familyId = randomUUID();
  const row = await RefreshSessionModel.create({
    userId,
    tokenHash: randomUUID(),
    familyId,
    sessionVersion: 0,
    signedInAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    ...overrides,
  });
  return { familyId, row };
};

const asUser = async (role: 'user' | 'admin', twoFactorEnabled = false) => {
  const user = await makeUser(role, twoFactorEnabled);
  const { familyId } = await startSignIn(user._id);
  const token = await signer.sign({ sub: user._id.toString(), role, sv: 0, fid: familyId });
  return `${ACCESS_COOKIE}=${token}`;
};

describe('requireAuth', () => {
  it('lets a valid user through and attaches req.user', async () => {
    const cookie = await asUser('user');
    const res = await request(app).get('/user-only').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(typeof res.body.id).toBe('string');
  });

  it('rejects no cookie, an empty cookie, and a forged cookie', async () => {
    expect((await request(app).get('/user-only')).status).toBe(401);
    expect((await request(app).get('/user-only').set('Cookie', `${ACCESS_COOKIE}=`)).status).toBe(
      401,
    );
    expect(
      (await request(app).get('/user-only').set('Cookie', `${ACCESS_COOKIE}=x.y.z`)).status,
    ).toBe(401);
  });

  it('rejects a token minted before the account’s session version moved', async () => {
    const user = await makeUser('user');
    const { familyId } = await startSignIn(user._id);
    const token = await signer.sign({
      sub: user._id.toString(),
      role: 'user',
      sv: 0,
      fid: familyId,
    });
    const cookie = `${ACCESS_COOKIE}=${token}`;
    expect((await request(app).get('/user-only').set('Cookie', cookie)).status).toBe(200);

    await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });

    expect((await request(app).get('/user-only').set('Cookie', cookie)).status).toBe(401);
  });

  it('treats a user document from before the field existed as version 0', async () => {
    const user = await makeUser('user');
    await UserModel.collection.updateOne({ _id: user._id }, { $unset: { sessionVersion: 1 } });
    const { familyId } = await startSignIn(user._id);
    const token = await signer.sign({
      sub: user._id.toString(),
      role: 'user',
      sv: 0,
      fid: familyId,
    });

    const res = await request(app).get('/user-only').set('Cookie', `${ACCESS_COOKIE}=${token}`);

    expect(res.status).toBe(200);
  });

  it('rejects a validly signed token minted before the claim existed', async () => {
    const user = await makeUser('user');
    const legacy = await new SignJWT({ role: 'user' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user._id.toString())
      .setIssuer('automatic-trading')
      .setAudience('automatic-trading/api')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(env.JWT_SECRET));

    const res = await request(app).get('/user-only').set('Cookie', `${ACCESS_COOKIE}=${legacy}`);

    expect(res.status).toBe(401);
  });

  it('rejects a token that claims a newer session version than the database has', async () => {
    const user = await makeUser('user');
    const { familyId } = await startSignIn(user._id);
    const token = await signer.sign({
      sub: user._id.toString(),
      role: 'user',
      sv: 1,
      fid: familyId,
    });
    const res = await request(app).get('/user-only').set('Cookie', `${ACCESS_COOKIE}=${token}`);
    expect(res.status).toBe(401);
  });
});

describe('requireAuth and the sign-in a token belongs to (iron rule S9)', () => {
  const tokenFor = async (userId: Types.ObjectId, familyId: string) =>
    `${ACCESS_COOKIE}=${await signer.sign({ sub: userId.toString(), role: 'user', sv: 0, fid: familyId })}`;

  it('stops serving a token the moment its sign-in is ended, with minutes left on it', async () => {
    const user = await makeUser('user');
    const { familyId } = await startSignIn(user._id);
    const cookie = await tokenFor(user._id, familyId);
    expect((await request(app).get('/user-only').set('Cookie', cookie)).status).toBe(200);

    await RefreshSessionModel.updateMany({ familyId }, { $set: { revokedAt: new Date() } });

    expect((await request(app).get('/user-only').set('Cookie', cookie)).status).toBe(401);
  });

  it('keeps serving it across a refresh: the row it was minted with is retired, the next one is live', async () => {
    const user = await makeUser('user');
    const { familyId, row } = await startSignIn(user._id);
    const cookie = await tokenFor(user._id, familyId);
    await startSignIn(user._id, { familyId });
    await RefreshSessionModel.updateOne({ _id: row._id }, { $set: { revokedAt: new Date() } });

    expect((await request(app).get('/user-only').set('Cookie', cookie)).status).toBe(200);
  });

  it('refuses a validly signed token that names no sign-in at all', async () => {
    const user = await makeUser('user');
    await startSignIn(user._id);
    const withoutFid = await new SignJWT({ role: 'user', sv: 0 })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user._id.toString())
      .setIssuer('automatic-trading')
      .setAudience('automatic-trading/api')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(env.JWT_SECRET));

    const res = await request(app)
      .get('/user-only')
      .set('Cookie', `${ACCESS_COOKIE}=${withoutFid}`);

    expect(res.status).toBe(401);
  });

  it('refuses a token that names a sign-in that is not the account own', async () => {
    const user = await makeUser('user');
    const other = await UserModel.create({
      email: 'other@example.com',
      displayName: 'other',
      passwordHash: '$argon2id$fake',
    });
    const { familyId } = await startSignIn(other._id);

    const res = await request(app)
      .get('/user-only')
      .set('Cookie', await tokenFor(user._id, familyId));

    expect(res.status).toBe(401);
  });

  it('refuses a token whose sign-in does not exist, or ran out', async () => {
    const user = await makeUser('user');
    const { familyId } = await startSignIn(user._id, { expiresAt: new Date(Date.now() - 1000) });

    const expired = await request(app)
      .get('/user-only')
      .set('Cookie', await tokenFor(user._id, familyId));
    const unknown = await request(app)
      .get('/user-only')
      .set('Cookie', await tokenFor(user._id, randomUUID()));

    expect(expired.status).toBe(401);
    expect(unknown.status).toBe(401);
  });
});

describe('requireRole', () => {
  it('allows an admin who has two-factor on into an admin route', async () => {
    const cookie = await asUser('admin', true);
    expect((await request(app).get('/admin-only').set('Cookie', cookie)).status).toBe(200);
  });

  it('closes an admin route to an admin who has not turned two-factor on', async () => {
    const cookie = await asUser('admin', false);

    const res = await request(app).get('/admin-only').set('Cookie', cookie);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
  });

  it('closes it again the moment two-factor is turned off', async () => {
    const cookie = await asUser('admin', true);
    expect((await request(app).get('/admin-only').set('Cookie', cookie)).status).toBe(200);

    await UserModel.updateOne(
      { email: 'admin@example.com' },
      { $set: { twoFactorEnabled: false } },
    );

    const res = await request(app).get('/admin-only').set('Cookie', cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
  });

  it('does not ask a regular user for two-factor: they are simply not allowed', async () => {
    const cookie = await asUser('user', true);

    const res = await request(app).get('/admin-only').set('Cookie', cookie);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('does not make an admin route out of a route that regular users may use too', async () => {
    const cookie = await asUser('admin', false);
    expect((await request(app).get('/any-role').set('Cookie', cookie)).status).toBe(200);
  });

  it('forbids a regular user from an admin route', async () => {
    const cookie = await asUser('user');
    const res = await request(app).get('/admin-only').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });

  it('does not trust the role inside the token - the database wins', async () => {
    // Token says admin, database says user: a stolen/old token must not escalate.
    const user = await makeUser('user');
    const { familyId } = await startSignIn(user._id);
    const token = await signer.sign({
      sub: user._id.toString(),
      role: 'admin',
      sv: 0,
      fid: familyId,
    });
    const res = await request(app).get('/admin-only').set('Cookie', `${ACCESS_COOKIE}=${token}`);
    expect(res.status).toBe(403);
  });

  it('fails closed if used without requireAuth', async () => {
    // A misconfigured route must reject, never accidentally allow.
    expect((await request(app).get('/role-without-auth')).status).toBe(401);
  });
});
