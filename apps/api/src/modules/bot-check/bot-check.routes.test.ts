import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { BOT_CHECK_HEADER, type BotCheckAction } from '@app/shared';
import { createApp } from '../../app.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  createBotCheckFromVerifier,
  type BotCheck,
} from '../../platform/security/bot-check/bot-check.js';
import type {
  BotCheckVerifier,
  VerifyResult,
} from '../../platform/security/bot-check/turnstile-verifier.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
} from '../../test/helpers.js';
import { ContactMessageModel } from '../contact/contact-message.model.js';
import { PasswordResetTokenModel } from '../auth/password-reset/password-reset-token.model.js';
import { UserModel } from '../users/user.model.js';

useMemoryMongo();

const env = createTestEnv();
const logger = createTestLogger(env);

const GOOD = 'a-good-proof';
const PASSWORD = 'correct horse battery staple';
const MESSAGE = 'לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות';

/** A check whose Cloudflare says `verdict` for every proof but `GOOD`, which always passes. It remembers what it was asked. */
const checkWith = (verdict: VerifyResult) => {
  const verify = vi.fn<BotCheckVerifier['verify']>(async ({ token }) =>
    token === GOOD ? { outcome: 'passed', codes: [] } : verdict,
  );
  const botCheck = createBotCheckFromVerifier({
    siteKey: 'test-site-key-123456789',
    verifier: { verify },
    logger,
  });
  return { verify, botCheck };
};

const appWith = (botCheck: BotCheck) => {
  const mailer = createMemoryMailer();
  const app = createApp({
    env,
    logger,
    isDatabaseConnected: () => true,
    mailer,
    botCheck,
  });
  return { app, mailer };
};

const REFUSED: VerifyResult = { outcome: 'refused', codes: ['invalid-input-response'] };
const registration = (email = 'person@example.com') => ({
  email,
  password: PASSWORD,
  displayName: 'Someone',
  legal: ACCEPTED_LEGAL,
});

describe('GET /api/bot-check', () => {
  it('gives the public key of the check, and nothing else', async () => {
    const { app } = appWith(checkWith(REFUSED).botCheck);
    const res = await request(app).get('/api/bot-check');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ siteKey: 'test-site-key-123456789' });
  });

  it('gives null when the check is off, which is what a development machine sees', async () => {
    const app = createApp({ env, logger, isDatabaseConnected: () => true });
    const res = await request(app).get('/api/bot-check');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ siteKey: null });
  });

  it('needs no sign-in and is not kept: a visitor asks it before any form', async () => {
    const { app } = appWith(checkWith(REFUSED).botCheck);
    const res = await request(app).get('/api/bot-check');
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('POST /api/auth/register', () => {
  it('stops a request with no proof, and stores nothing and mails nothing', async () => {
    const { verify, botCheck } = checkWith(REFUSED);
    const { app, mailer } = appWith(botCheck);

    const res = await request(app).post('/api/auth/register').send(registration());
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('BOT_CHECK_FAILED');
    expect(await UserModel.countDocuments()).toBe(0);
    expect(mailer.sent).toHaveLength(0);
    expect(verify).not.toHaveBeenCalled();
  });

  it('stops a request whose proof Cloudflare refuses', async () => {
    const { botCheck } = checkWith(REFUSED);
    const { app } = appWith(botCheck);
    const res = await request(app)
      .post('/api/auth/register')
      .set(BOT_CHECK_HEADER, 'a-spent-proof')
      .send(registration());
    expect(res.status).toBe(403);
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('registers when the proof is good, asked under its own action', async () => {
    const { verify, botCheck } = checkWith(REFUSED);
    const { app } = appWith(botCheck);
    const res = await request(app)
      .post('/api/auth/register')
      .set(BOT_CHECK_HEADER, GOOD)
      .send(registration());
    expect(res.status).toBe(201);
    expect(await UserModel.countDocuments()).toBe(1);
    expect(verify).toHaveBeenCalledWith({
      token: GOOD,
      action: 'register' satisfies BotCheckAction,
    });
  });

  it('answers 400 for a form that is not valid, before it spends the visitor’s proof', async () => {
    const { verify, botCheck } = checkWith(REFUSED);
    const { app } = appWith(botCheck);
    const res = await request(app)
      .post('/api/auth/register')
      .set(BOT_CHECK_HEADER, GOOD)
      .send({ ...registration(), email: 'not-an-address' });
    expect(res.status).toBe(400);
    expect(verify).not.toHaveBeenCalled();
  });

  it('says 503 and stores nothing while Cloudflare cannot be asked', async () => {
    const { botCheck } = checkWith({ outcome: 'unavailable', codes: [] });
    const { app } = appWith(botCheck);
    const res = await request(app)
      .post('/api/auth/register')
      .set(BOT_CHECK_HEADER, 'any-proof')
      .send(registration());
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('BOT_CHECK_UNAVAILABLE');
    expect(await UserModel.countDocuments()).toBe(0);
  });
});

describe('POST /api/auth/password-reset/request', () => {
  const ask = (app: ReturnType<typeof appWith>['app'], proof?: string) => {
    const req = request(app).post('/api/auth/password-reset/request');
    return (proof === undefined ? req : req.set(BOT_CHECK_HEADER, proof)).send({
      email: 'person@example.com',
    });
  };

  it('stops a request with no proof or a bad one, and no link is made', async () => {
    const { botCheck } = checkWith(REFUSED);
    const { app, mailer } = appWith(botCheck);

    expect((await ask(app)).status).toBe(403);
    expect((await ask(app, 'a-spent-proof')).status).toBe(403);
    expect(await PasswordResetTokenModel.countDocuments()).toBe(0);
    expect(mailer.sent).toHaveLength(0);
  });

  it('answers as before when the proof is good, asked under its own action', async () => {
    const { verify, botCheck } = checkWith(REFUSED);
    const { app } = appWith(botCheck);
    const res = await ask(app, GOOD);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ ok: true });
    expect(verify).toHaveBeenCalledWith({
      token: GOOD,
      action: 'password-reset' satisfies BotCheckAction,
    });
  });

  it('leaves the form with the new password to its secret link: no proof is asked for it', async () => {
    const { verify, botCheck } = checkWith(REFUSED);
    const { app } = appWith(botCheck);
    const res = await request(app)
      .post('/api/auth/password-reset')
      .send({ token: 'x'.repeat(43), password: PASSWORD });
    expect(res.status).not.toBe(403);
    expect(verify).not.toHaveBeenCalled();
  });
});

describe('POST /api/contact - a visitor', () => {
  const write = (app: ReturnType<typeof appWith>['app'], proof?: string) => {
    const req = request(app).post('/api/contact');
    return (proof === undefined ? req : req.set(BOT_CHECK_HEADER, proof)).send({
      email: 'someone@example.com',
      topic: 'account',
      message: MESSAGE,
    });
  };

  it('stops a request with no proof or a bad one, and nothing reaches the inbox', async () => {
    const { botCheck } = checkWith(REFUSED);
    const { app } = appWith(botCheck);

    expect((await write(app)).status).toBe(403);
    expect((await write(app, 'a-spent-proof')).status).toBe(403);
    expect(await ContactMessageModel.countDocuments()).toBe(0);
  });

  it('stores the message when the proof is good, asked under its own action', async () => {
    const { verify, botCheck } = checkWith(REFUSED);
    const { app } = appWith(botCheck);
    const res = await write(app, GOOD);
    expect(res.status).toBe(201);
    expect(await ContactMessageModel.countDocuments()).toBe(1);
    expect(verify).toHaveBeenCalledWith({
      token: GOOD,
      action: 'contact' satisfies BotCheckAction,
    });
  });
});

describe('what is NOT behind the check', () => {
  it('lets a person sign in with no proof: whoever holds a bot on real money must always be able to stop it', async () => {
    const { verify, botCheck } = checkWith({ outcome: 'unavailable', codes: [] });
    const { app } = appWith(botCheck);
    // The account is made by a request that carries a good proof, as a person would.
    const registered = await request(app)
      .post('/api/auth/register')
      .set(BOT_CHECK_HEADER, GOOD)
      .send(registration());
    expect(registered.status).toBe(201);
    verify.mockClear();

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'person@example.com', password: PASSWORD });
    expect(login.status).toBe(200);
    // And a wrong password is the lock's business, not the check's.
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: 'person@example.com', password: 'a wrong password entirely' });
    expect(wrong.status).toBe(401);
    expect(verify).not.toHaveBeenCalled();
  });

  it('lets a signed-in account write to the operator with no proof', async () => {
    const { verify, botCheck } = checkWith({ outcome: 'unavailable', codes: [] });
    const { app } = appWith(botCheck);
    const registered = await request(app)
      .post('/api/auth/register')
      .set(BOT_CHECK_HEADER, GOOD)
      .send(registration());
    const raw = registered.headers['set-cookie'];
    const cookie = (Array.isArray(raw) ? raw : [String(raw)])
      .map((c) => c.split(';')[0]!)
      .join('; ');
    verify.mockClear();

    const res = await request(app)
      .post('/api/contact/me')
      .set('Cookie', cookie)
      .send({ topic: 'account', message: MESSAGE });
    expect(res.status).toBe(201);
    expect(verify).not.toHaveBeenCalled();
  });
});
