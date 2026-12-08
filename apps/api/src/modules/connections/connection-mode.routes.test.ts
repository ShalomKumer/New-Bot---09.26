import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import type { ExchangeKeyVerifier } from '../../exchanges/adapter.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  forgetUsedCodes,
  RISK_ACCEPTED,
  totpNow,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';
import { MAX_FAILED_LOGINS } from '../auth/password/lockout.js';
import { ConnectionModel } from './connection.model.js';
import type { SymbolMarket } from '../bots/symbol-check/symbol-check.js';
import { tradesAnyPair } from '../../test/fake-exchange.js';

useMemoryMongo();

const env = createTestEnv();
const PASSWORD = 'correct horse battery staple';

/** A normal exchange: every key is a trade-only key of an account of its own. */
const adapter: ExchangeKeyVerifier & SymbolMarket = {
  id: 'binance',
  network: 'testnet',
  getSymbolRules: tradesAnyPair,
  verifyApiKey: async ({ apiKey }) => ({
    accountId: `uid-of-${apiKey}`,
    canTrade: true,
    canWithdraw: false,
  }),
};

const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [adapter],
});

afterEach(() => {
  vi.restoreAllMocks();
});

const cookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const registerUser = async (email: string) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Shalom', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieOf(res), userId };
};

let botCounter = 0;

const createActiveStrategy = async () => {
  const admin = await registerUser('admin@example.com');
  await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(admin.userId, env);
  botCounter += 1;
  const created = await request(app)
    .post('/api/admin/bots')
    .set('Cookie', admin.cookie)
    .send({ key: `mode-bot-${botCounter}`, name: 'Mode bot', symbol: 'BTCUSDT', timeframe: '1D' });
  expect(created.status).toBe(201);
  const activated = await request(app)
    .patch(`/api/admin/bots/${created.body.bot.id}/status`)
    .set('Cookie', admin.cookie)
    .send({ status: 'active' });
  expect(activated.status).toBe(200);
  return created.body.bot as { id: string };
};

let keyCounter = 0;

const startBot = (cookie: string, botId: string, overrides: Record<string, unknown> = {}) => {
  keyCounter += 1;
  return request(app)
    .post('/api/connections')
    .set('Cookie', cookie)
    .send({
      botId,
      exchange: 'binance',
      label: 'BTC sub-account',
      subAccountRef: `sub-${keyCounter}`,
      apiKey: `a-valid-looking-key-${keyCounter}`,
      apiSecret: 'a-valid-looking-secret',
      riskAccepted: RISK_ACCEPTED,
      mode: 'manual',
      ...overrides,
    });
};

/** A person with a MANUAL bot, the starting point of every mode change below. */
const setup = async (mode: 'manual' | 'auto' = 'manual') => {
  const strategy = await createActiveStrategy();
  const { cookie, userId } = await registerUser('shalom@example.com');
  const started = await startBot(cookie, strategy.id, { mode });
  expect(started.status).toBe(201);
  return { cookie, userId, strategy, id: started.body.connection.id as string };
};

const changeMode = (cookie: string, id: string, body: Record<string, unknown>) =>
  request(app).put(`/api/connections/${id}/mode`).set('Cookie', cookie).send(body);

const toAuto = (cookie: string, id: string, extra: Record<string, unknown> = {}) =>
  changeMode(cookie, id, { mode: 'auto', currentPassword: PASSWORD, ...extra });

const modeOf = async (id: string) => (await ConnectionModel.findById(id).lean())?.mode;

const failedPasswords = async (userId: string) =>
  (await UserModel.findById(userId).select('+failedLoginCount').lean())?.failedLoginCount ?? 0;

describe('starting a bot with a mode', () => {
  it('starts nothing when the request names no mode: the choice is the person’s, never a default', async () => {
    const strategy = await createActiveStrategy();
    const { cookie } = await registerUser('shalom@example.com');

    const res = await startBot(cookie, strategy.id, { mode: undefined });

    expect(res.status).toBe(400);
    expect(await ConnectionModel.countDocuments()).toBe(0);
  });

  it('starts manual when the request says manual', async () => {
    const strategy = await createActiveStrategy();
    const { cookie } = await registerUser('shalom@example.com');

    const res = await startBot(cookie, strategy.id, { mode: 'manual' });

    expect(res.status).toBe(201);
    expect(res.body.connection.mode).toBe('manual');
  });

  it('starts in the mode the request names, automatic too, without a password', async () => {
    const strategy = await createActiveStrategy();
    const { cookie } = await registerUser('shalom@example.com');

    const res = await startBot(cookie, strategy.id, { mode: 'auto' });

    expect(res.status).toBe(201);
    expect(res.body.connection.mode).toBe('auto');
    expect(await modeOf(res.body.connection.id)).toBe('auto');
  });

  it('refuses a mode that is not one of the two, and starts nothing', async () => {
    const strategy = await createActiveStrategy();
    const { cookie } = await registerUser('shalom@example.com');

    for (const mode of ['automatic', '', 'AUTO', null, 1]) {
      const res = await startBot(cookie, strategy.id, { mode });
      expect(res.status, String(mode)).toBe(400);
    }
    expect(await ConnectionModel.countDocuments()).toBe(0);
  });

  it('writes the mode in the log entry of the start', async () => {
    const strategy = await createActiveStrategy();
    const { cookie, userId } = await registerUser('shalom@example.com');

    await startBot(cookie, strategy.id, { mode: 'auto' });

    const entry = await waitForAuditEntry({ action: 'connection.create', actorUserId: userId });
    expect(entry.metadata).toMatchObject({ mode: 'auto' });
  });
});

describe('PUT /api/connections/:id/mode - the shape of the request', () => {
  it('needs a session', async () => {
    const res = await request(app)
      .put(`/api/connections/${new Types.ObjectId().toString()}/mode`)
      .send({ mode: 'manual' });
    expect(res.status).toBe(401);
  });

  it("answers another person's bot exactly like one that does not exist", async () => {
    const { id } = await setup();
    const stranger = await registerUser('stranger@example.com');

    const theirs = await changeMode(stranger.cookie, id, { mode: 'manual' });
    const missing = await changeMode(stranger.cookie, new Types.ObjectId().toString(), {
      mode: 'manual',
    });

    expect(theirs.status).toBe(404);
    expect(theirs.body).toEqual(missing.body);
    expect(await modeOf(id)).toBe('manual');
  });

  it('refuses what is not exactly one of the two shapes', async () => {
    const { cookie, id } = await setup();
    const bodies: Record<string, unknown>[] = [
      {},
      { mode: 'automatic' },
      { mode: 'manual', currentPassword: PASSWORD },
      { mode: 'manual', extra: 1 },
      { mode: 'auto' },
      { mode: 'auto', currentPassword: '' },
      { mode: 'auto', currentPassword: PASSWORD, userId: 'x' },
      { mode: 'auto', currentPassword: PASSWORD, twoFactorCode: 'not a code' },
    ];

    for (const body of bodies) {
      const res = await changeMode(cookie, id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(await modeOf(id)).toBe('manual');
  });
});

describe('PUT /api/connections/:id/mode - to manual', () => {
  it('is one press, with no password, and the change is in the security log', async () => {
    const { cookie, userId, id } = await setup('auto');

    const res = await changeMode(cookie, id, { mode: 'manual' });

    expect(res.status).toBe(200);
    expect(res.body.connection.mode).toBe('manual');
    expect(await modeOf(id)).toBe('manual');
    const entry = await waitForAuditEntry({
      action: 'connection.mode_change',
      actorUserId: userId,
    });
    expect(entry.outcome).toBe('success');
    expect(entry.targetId).toBe(id);
    expect(entry.metadata).toEqual({ from: 'auto', to: 'manual' });
  });

  it('is open to a person who has not accepted the newest documents: whoever declines can still stop what trades alone', async () => {
    const { cookie, userId, id } = await setup('auto');
    await UserModel.updateOne({ _id: userId }, { $unset: { termsVersion: 1, privacyVersion: 1 } });

    const res = await changeMode(cookie, id, { mode: 'manual' });

    expect(res.status).toBe(200);
    expect(await modeOf(id)).toBe('manual');
  });

  it('is refused with its own code when the bot is already manual, and costs nothing', async () => {
    const { cookie, id } = await setup('manual');

    const res = await changeMode(cookie, id, { mode: 'manual' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MODE_UNCHANGED');
  });

  it('takes a bot that has no mode (one made before the choice existed) to manual', async () => {
    const { cookie, id } = await setup();
    await ConnectionModel.updateOne({ _id: id }, { $unset: { mode: 1 } });

    const res = await changeMode(cookie, id, { mode: 'manual' });

    expect(res.status).toBe(200);
    expect(await modeOf(id)).toBe('manual');
  });
});

describe('PUT /api/connections/:id/mode - to automatic', () => {
  it('asks the password: a wrong one changes nothing, and is counted and logged with its reason', async () => {
    const { cookie, userId, id } = await setup();

    const res = await toAuto(cookie, id, { currentPassword: 'a wrong password' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    expect(await modeOf(id)).toBe('manual');
    expect(await failedPasswords(userId)).toBe(1);
    const entry = await waitForAuditEntry({
      action: 'connection.mode_change',
      actorUserId: userId,
      outcome: 'failure',
    });
    expect(entry.metadata).toMatchObject({ reason: 'wrong_password' });
    expect(JSON.stringify(entry.toObject())).not.toContain('a wrong password');
  });

  it('shares the lock of the login page: after the wrong guesses even the right password is refused', async () => {
    const { cookie, id } = await setup();

    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await toAuto(cookie, id, { currentPassword: `wrong ${String(i)}` });
    }
    const res = await toAuto(cookie, id);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(await modeOf(id)).toBe('manual');
  });

  it('with the right password makes the bot automatic and writes what changed to the security log', async () => {
    const { cookie, userId, id } = await setup();

    const res = await toAuto(cookie, id);

    expect(res.status).toBe(200);
    expect(res.body.connection.mode).toBe('auto');
    expect(await modeOf(id)).toBe('auto');
    const entry = await waitForAuditEntry({
      action: 'connection.mode_change',
      actorUserId: userId,
      outcome: 'success',
    });
    expect(entry.metadata).toEqual({ from: 'manual', to: 'auto' });
    expect(JSON.stringify(entry.toObject())).not.toContain(PASSWORD);
  });

  it('makes no change, and says so with its own code, when the log cannot take the entry first', async () => {
    const { cookie, id } = await setup();
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(new Error('the log is down'));

    const res = await toAuto(cookie, id);

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('MODE_CHANGE_NOT_RECORDED');
    expect(await modeOf(id)).toBe('manual');
  });

  it('is refused for a person who has not accepted the newest documents, before the password is counted', async () => {
    const { cookie, userId, id } = await setup();
    await UserModel.updateOne({ _id: userId }, { $unset: { termsVersion: 1, privacyVersion: 1 } });

    const res = await toAuto(cookie, id, { currentPassword: 'a wrong password' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
    expect(await failedPasswords(userId)).toBe(0);
    expect(await modeOf(id)).toBe('manual');
  });

  it('costs no attempt when the bot is already automatic', async () => {
    const { cookie, userId, id } = await setup('auto');

    const res = await toAuto(cookie, id, { currentPassword: 'a wrong password' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MODE_UNCHANGED');
    expect(await failedPasswords(userId)).toBe(0);
  });

  it('asks a Google-only account to add a password first, like every other proof', async () => {
    const { cookie, userId, id } = await setup();
    await UserModel.updateOne({ _id: userId }, { $unset: { passwordHash: 1 } });

    const res = await toAuto(cookie, id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_PASSWORD');
    expect(await modeOf(id)).toBe('manual');
  });

  it('asks the password even for a bot that has no mode: automatic is the dangerous direction', async () => {
    const { cookie, id } = await setup();
    await ConnectionModel.updateOne({ _id: id }, { $unset: { mode: 1 } });

    const refused = await toAuto(cookie, id, { currentPassword: 'a wrong password' });
    const accepted = await toAuto(cookie, id);

    expect(refused.status).toBe(400);
    expect(accepted.status).toBe(200);
    expect(await modeOf(id)).toBe('auto');
  });

  it('makes one change when two presses arrive together', async () => {
    const { cookie, id } = await setup();

    const [a, b] = await Promise.all([toAuto(cookie, id), toAuto(cookie, id)]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await modeOf(id)).toBe('auto');
  });
});

describe('PUT /api/connections/:id/mode - to automatic, with two-factor on', () => {
  const withTwoFactor = async () => {
    const scene = await setup();
    const secret = await enableTwoFactorFor(scene.userId, env);
    return { ...scene, secret };
  };

  it('asks for the code first: without it nothing is counted, and nothing changes', async () => {
    const { cookie, userId, id } = await withTwoFactor();

    const res = await toAuto(cookie, id, { currentPassword: 'a wrong password' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TWO_FACTOR_CODE_REQUIRED');
    expect(await failedPasswords(userId)).toBe(0);
    expect(await modeOf(id)).toBe('manual');
  });

  it('refuses a wrong code and logs why', async () => {
    const { cookie, userId, id, secret } = await withTwoFactor();
    const wrong = totpNow(secret) === '000000' ? '000001' : '000000';

    const res = await toAuto(cookie, id, { twoFactorCode: wrong });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(await modeOf(id)).toBe('manual');
    const entry = await waitForAuditEntry({
      action: 'connection.mode_change',
      actorUserId: userId,
      outcome: 'failure',
    });
    expect(entry.metadata).toMatchObject({ reason: 'wrong_code' });
  });

  it('takes the right password and the right code - and the same code cannot be used twice', async () => {
    const { cookie, userId, id, secret } = await withTwoFactor();
    const code = totpNow(secret);

    const first = await toAuto(cookie, id, { twoFactorCode: code });
    expect(first.status).toBe(200);
    expect(await modeOf(id)).toBe('auto');

    expect((await changeMode(cookie, id, { mode: 'manual' })).status).toBe(200);
    const again = await toAuto(cookie, id, { twoFactorCode: code });

    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(await modeOf(id)).toBe('manual');

    await forgetUsedCodes(userId);
    expect((await toAuto(cookie, id, { twoFactorCode: totpNow(secret) })).status).toBe(200);
  });

  it('is not asked for the code to go back to manual', async () => {
    const { cookie, userId, id, secret } = await withTwoFactor();
    await toAuto(cookie, id, { twoFactorCode: totpNow(secret) });
    await forgetUsedCodes(userId);

    const res = await changeMode(cookie, id, { mode: 'manual' });

    expect(res.status).toBe(200);
  });
});
