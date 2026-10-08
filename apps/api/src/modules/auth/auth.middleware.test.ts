import express from 'express';
import { describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { createErrorHandler } from '../../platform/http/error-handler.js';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../test/helpers.js';
import { UserModel } from '../users/user.model.js';
import { createRequireAuth, requireRole } from './auth.middleware.js';
import { ACCESS_COOKIE } from './cookies.js';
import { createAccessTokenSigner } from './tokens.js';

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
app.use(createErrorHandler(createTestLogger(env)));

const makeUser = (role: 'user' | 'admin') =>
  UserModel.create({
    email: `${role}@example.com`,
    displayName: role,
    passwordHash: '$argon2id$fake',
    role,
  });

const asUser = async (role: 'user' | 'admin') => {
  const user = await makeUser(role);
  const token = await signer.sign({ sub: user._id.toString(), role, sv: 0 });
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
    const token = await signer.sign({ sub: user._id.toString(), role: 'user', sv: 0 });
    const cookie = `${ACCESS_COOKIE}=${token}`;
    expect((await request(app).get('/user-only').set('Cookie', cookie)).status).toBe(200);

    await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });

    expect((await request(app).get('/user-only').set('Cookie', cookie)).status).toBe(401);
  });

  it('treats a user document from before the field existed as version 0', async () => {
    const user = await makeUser('user');
    await UserModel.collection.updateOne({ _id: user._id }, { $unset: { sessionVersion: 1 } });
    const token = await signer.sign({ sub: user._id.toString(), role: 'user', sv: 0 });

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
    const token = await signer.sign({ sub: user._id.toString(), role: 'user', sv: 1 });
    const res = await request(app).get('/user-only').set('Cookie', `${ACCESS_COOKIE}=${token}`);
    expect(res.status).toBe(401);
  });
});

describe('requireRole', () => {
  it('allows an admin into an admin route', async () => {
    const cookie = await asUser('admin');
    expect((await request(app).get('/admin-only').set('Cookie', cookie)).status).toBe(200);
  });

  it('forbids a regular user from an admin route', async () => {
    const cookie = await asUser('user');
    const res = await request(app).get('/admin-only').set('Cookie', cookie);
    expect(res.status).toBe(403);
  });

  it('does not trust the role inside the token - the database wins', async () => {
    // Token says admin, database says user: a stolen/old token must not escalate.
    const user = await makeUser('user');
    const token = await signer.sign({ sub: user._id.toString(), role: 'admin', sv: 0 });
    const res = await request(app).get('/admin-only').set('Cookie', `${ACCESS_COOKIE}=${token}`);
    expect(res.status).toBe(403);
  });

  it('fails closed if used without requireAuth', async () => {
    // A misconfigured route must reject, never accidentally allow.
    expect((await request(app).get('/role-without-auth')).status).toBe(401);
  });
});
