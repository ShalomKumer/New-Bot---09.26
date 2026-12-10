import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { createMemoryMailer, type OutgoingEmail } from '../../../platform/mail/mailer.js';
import {
  acceptedLegalFlags,
  connectionAccountFixture,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  giveBackupCodesTo,
  totpNow,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { orderContextFixture } from '../../../test/engine-fixtures.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { BotModel } from '../../bots/bot.model.js';
import { ConnectionModel } from '../../connections/connection.model.js';
import { RefreshSessionModel } from '../../auth/session/refresh-session.model.js';
import { EmailVerificationTokenModel } from '../../auth/email-verification/email-verification-token.model.js';
import { hashPassword } from '../../auth/password/password.js';
import { ContactMessageModel } from '../../contact/contact-message.model.js';
import { ContactReplyModel } from '../../contact/contact-reply.model.js';
import { ConsentModel } from '../../legal/consent.model.js';
import { OrderModel } from '../../orders/order.model.js';
import { UserModel } from '../../users/user.model.js';
import { DATA_EXPORT_COOLDOWN_SECONDS } from './data-export.service.js';
import { DEFAULT_ROW_LIMIT } from './personal-data-map.js';
import { DataExportTokenModel } from './data-export-token.model.js';

useMemoryMongo();

const env = createTestEnv();
const mailer = createMemoryMailer();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  mailer,
});

afterEach(() => {
  vi.restoreAllMocks();
  mailer.clear();
  mailer.failWith(null);
});

const PASSWORD = 'correct horse battery staple';
const PASSWORD_HASH = await hashPassword(PASSWORD);
const EMAIL = 'shalom@example.com';
const OTHER = 'other@example.com';
const TOKEN_PATTERN = /account\/export\?token=([A-Za-z0-9_-]{43})/;

const makeUser = (overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email: EMAIL,
    displayName: 'Shalom',
    passwordHash: PASSWORD_HASH,
    emailVerified: true,
    ...acceptedLegalFlags(),
    ...overrides,
  });

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const signInAs = async (email: string) => {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return cookieHeader(res);
};
const signIn = () => signInAs(EMAIL);

const ask = (cookie: string, body: unknown = {}) =>
  request(app)
    .post('/api/account/data-export')
    .set('Cookie', cookie)
    .send(body as object);
const download = (cookie: string, token: string) =>
  request(app).post('/api/account/data-export/download').set('Cookie', cookie).send({ token });

const tokenIn = (email: OutgoingEmail): string => {
  const match = TOKEN_PATTERN.exec(email.text);
  expect(match).not.toBeNull();
  return match![1]!;
};
const mailTo = (to: string): OutgoingEmail => {
  const found = mailer.sent.filter((email) => email.to === to);
  expect(found).toHaveLength(1);
  return found[0]!;
};

/** Asks and returns the token that went to the account's address. */
const askAndRead = async (cookie: string, to = EMAIL, body: unknown = {}): Promise<string> => {
  const res = await ask(cookie, body);
  expect(res.status).toBe(200);
  return tokenIn(mailTo(to));
};

/** Lets the cooldown go by without waiting for it. */
const skipCooldown = () =>
  UserModel.updateOne(
    { email: EMAIL },
    {
      $set: {
        dataExportSentAt: new Date(Date.now() - (DATA_EXPORT_COOLDOWN_SECONDS + 1) * 1000),
      },
    },
  );

describe('POST /api/account/data-export', () => {
  it('needs a session', async () => {
    const res = await request(app).post('/api/account/data-export').send({});
    expect(res.status).toBe(401);
    expect(mailer.sent).toHaveLength(0);
  });

  it('is closed to an account whose email is not verified', async () => {
    await makeUser({ emailVerified: false });
    const res = await ask(await signIn());
    expect(res.status).toBe(403);
    expect(mailer.sent).toHaveLength(0);
  });

  it('is open to an account that has not accepted the current documents', async () => {
    await makeUser({ termsVersion: undefined, privacyVersion: undefined });
    const res = await ask(await signIn());
    expect(res.status).toBe(200);
  });

  it('emails a single-use link to the account’s own address, and says where it went', async () => {
    await makeUser();
    const res = await ask(await signIn());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sentTo: EMAIL });
    expect(res.headers['cache-control']).toBe('no-store');
    const mail = mailTo(EMAIL);
    expect(mail.subject).toContain('המידע האישי');
    expect(tokenIn(mail)).toHaveLength(43);
    // Only the hash is stored.
    const rows = await DataExportTokenModel.find({});
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0])).not.toContain(tokenIn(mail));
    await waitForAuditEntry({ action: 'account.data_export_request', outcome: 'success' });
  });

  it('refuses a body that is not what the page sends', async () => {
    await makeUser();
    const cookie = await signIn();
    for (const body of [{ extra: 1 }, { twoFactorCode: 'abc' }, { twoFactorCode: 123456 }]) {
      const res = await ask(cookie, body);
      expect(res.status).toBe(400);
    }
    expect(mailer.sent).toHaveLength(0);
  });

  it('makes the second request of the same minute wait, with one mail only', async () => {
    await makeUser();
    const cookie = await signIn();
    expect((await ask(cookie)).status).toBe(200);
    const second = await ask(cookie);

    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('DATA_EXPORT_COOLDOWN');
    expect(mailer.sent).toHaveLength(1);
  });

  it('sends one mail when two requests arrive together', async () => {
    await makeUser();
    const cookie = await signIn();
    const results = await Promise.all([ask(cookie), ask(cookie), ask(cookie)]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 429, 429]);
    expect(mailer.sent).toHaveLength(1);
  });

  it('a newer link replaces the older one', async () => {
    await makeUser();
    const cookie = await signIn();
    const first = await askAndRead(cookie);
    await skipCooldown();
    mailer.clear();
    const second = await askAndRead(cookie);

    expect(first).not.toBe(second);
    expect(await DataExportTokenModel.countDocuments({})).toBe(1);
    expect((await download(cookie, first)).status).toBe(400);
    expect((await download(cookie, second)).status).toBe(200);
  });

  it('keeps the link the person already had when the mail for a newer one does not leave', async () => {
    await makeUser();
    const cookie = await signIn();
    const first = await askAndRead(cookie);
    await skipCooldown();
    mailer.failWith(new Error('smtp down'));

    expect((await ask(cookie)).status).toBe(503);

    expect(await DataExportTokenModel.countDocuments({})).toBe(1);
    expect((await download(cookie, first)).status).toBe(200);
  });

  it('gives the minute back when the mail does not leave, and keeps no link', async () => {
    await makeUser();
    const cookie = await signIn();
    mailer.failWith(new Error('smtp down'));
    const failed = await ask(cookie);

    expect(failed.status).toBe(503);
    expect(failed.body.error.code).toBe('EMAIL_NOT_SENT');
    expect(await DataExportTokenModel.countDocuments({})).toBe(0);

    mailer.failWith(null);
    expect((await ask(cookie)).status).toBe(200);
  });

  describe('with two-factor on', () => {
    it('needs the code, and counts nothing before it is given', async () => {
      const user = await makeUser();
      const cookie = await signIn();
      await enableTwoFactorFor(user._id, env);

      const res = await ask(cookie);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('TWO_FACTOR_CODE_REQUIRED');
      expect(mailer.sent).toHaveLength(0);
      expect(
        (await UserModel.findById(user._id).select('+twoFactorFailedCount'))?.twoFactorFailedCount,
      ).toBe(0);
    });

    it('refuses a wrong code, counts it on the code lock, and leaves the minute free', async () => {
      const user = await makeUser();
      const cookie = await signIn();
      const secret = await enableTwoFactorFor(user._id, env);

      const wrong = await ask(cookie, { twoFactorCode: '000000' });
      expect(wrong.status).toBe(400);
      expect(wrong.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
      expect(mailer.sent).toHaveLength(0);
      expect(
        (await UserModel.findById(user._id).select('+twoFactorFailedCount'))?.twoFactorFailedCount,
      ).toBe(1);

      // The refused code did not cost the person the minute.
      expect((await ask(cookie, { twoFactorCode: totpNow(secret) })).status).toBe(200);
      expect(mailer.sent).toHaveLength(1);
    });

    it('accepts a backup code, once', async () => {
      const user = await makeUser();
      const cookie = await signIn();
      await enableTwoFactorFor(user._id, env);
      const [code] = await giveBackupCodesTo(user._id, env);

      expect((await ask(cookie, { twoFactorCode: code })).status).toBe(200);
      await skipCooldown();
      const again = await ask(cookie, { twoFactorCode: code });
      expect(again.status).toBe(400);
    });
  });
});

describe('POST /api/account/data-export/download', () => {
  it('needs a session', async () => {
    const res = await request(app)
      .post('/api/account/data-export/download')
      .send({ token: 'a'.repeat(43) });
    expect(res.status).toBe(401);
  });

  it('hands the file out as a download that no cache keeps, and spends the link', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);

    const res = await download(cookie, token);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.account.email).toBe(EMAIL);
    expect(typeof res.body.about).toBe('string');
    expect(res.body.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await waitForAuditEntry({ action: 'account.data_export', outcome: 'success' });

    const second = await download(cookie, token);
    expect(second.status).toBe(400);
    expect(second.body.error.code).toBe('INVALID_DATA_EXPORT_TOKEN');
  });

  it('gives the file to only one of two downloads that arrive together', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);

    const results = await Promise.all([
      download(cookie, token),
      download(cookie, token),
      download(cookie, token),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400, 400]);
  });

  it('refuses a token that is not the shape of one, and one nobody was given', async () => {
    await makeUser();
    const cookie = await signIn();
    for (const token of ['', 'short', 'a'.repeat(44), 'a'.repeat(42) + '!']) {
      expect((await download(cookie, token)).status).toBe(400);
    }
    const unknown = await download(cookie, 'A'.repeat(43));
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('INVALID_DATA_EXPORT_TOKEN');
    await waitForAuditEntry({ action: 'account.data_export', outcome: 'failure' });
  });

  it('refuses a body with anything else in it', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    const res = await request(app)
      .post('/api/account/data-export/download')
      .set('Cookie', cookie)
      .send({ token, userId: 'x' });
    expect(res.status).toBe(400);
  });

  it('does not work for another account, and does not spend the owner’s link', async () => {
    await makeUser();
    await makeUser({ email: OTHER, displayName: 'Other' });
    const owner = await signIn();
    const stranger = await signInAs(OTHER);
    const token = await askAndRead(owner);

    const res = await download(stranger, token);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_DATA_EXPORT_TOKEN');
    // Nothing of the owner is in what the stranger got, and the refusal is recorded for what it is.
    expect(JSON.stringify(res.body)).not.toContain(EMAIL);
    await waitForAuditEntry({
      action: 'account.data_export',
      outcome: 'failure',
      'metadata.reason': 'wrong_user',
    });

    expect((await download(owner, token)).status).toBe(200);
  });

  it('does not work after it expired', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    await DataExportTokenModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    expect((await download(cookie, token)).status).toBe(400);
    await waitForAuditEntry({
      action: 'account.data_export',
      outcome: 'failure',
      'metadata.reason': 'expired',
    });
  });

  it('does not work once the sessions of the account ended', async () => {
    await makeUser();
    const token = await askAndRead(await signIn());
    await UserModel.updateOne({ email: EMAIL }, { $inc: { sessionVersion: 1 } });

    expect((await download(await signIn(), token)).status).toBe(400);
  });

  it('does not work once the address changed', async () => {
    await makeUser();
    const token = await askAndRead(await signIn());
    await UserModel.updateOne({ email: EMAIL }, { $set: { email: 'moved@example.com' } });

    expect((await download(await signInAs('moved@example.com'), token)).status).toBe(400);
  });

  it('gives the link back when the file could not be built', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    vi.spyOn(AuditLogModel, 'find').mockImplementationOnce(() => {
      throw new Error('database hiccup');
    });

    expect((await download(cookie, token)).status).toBe(500);
    // Nothing was handed out, so the same link works again.
    expect((await download(cookie, token)).status).toBe(200);
  });
});

describe('what the file holds', () => {
  /** Strings that stand for secrets and for other people's data: none may ever appear in a file. */
  const LEAK = {
    keyCiphertext: Buffer.from('LEAK-API-KEY').toString('base64'),
    secretCiphertext: Buffer.from('LEAK-API-SECRET').toString('base64'),
    orderError: 'LEAK-ORDER-ERROR',
    exchangeResponse: 'LEAK-EXCHANGE-RAW',
    auditMetadata: 'LEAK-AUDIT-METADATA',
    strangerLabel: 'LEAK-STRANGER-LABEL',
    strangerIp: '198.51.100.99',
    strangerUserAgent: 'LEAK-STRANGER-UA',
    attackerIp: '192.0.2.66',
    attackerUserAgent: 'LEAK-ATTACKER-UA',
    visitorMessage: 'LEAK-VISITOR-MESSAGE-WITH-THE-SAME-ADDRESS',
    strangerMessage: 'LEAK-STRANGER-MESSAGE',
    strangerReply: 'LEAK-STRANGER-REPLY',
    handler: 'LEAK-HANDLER',
  } as const;
  const placeholder = (ciphertext: string) => ({ v: 1, iv: 'aXY=', ciphertext, tag: 'dGFn' });

  /** An account with something in every collection, a stranger with the same, and the file of the first. */
  const fullAccount = async () => {
    const user = await makeUser({ googleId: 'google-sub-1' });
    const stranger = await makeUser({ email: OTHER, displayName: 'Other' });
    const cookie = await signIn();
    await signInAs(OTHER);

    const strategy = await BotModel.create({
      key: 'btc-daily',
      name: 'BTC daily',
      symbol: 'BTCUSDT',
      timeframe: '1D',
      createdBy: stranger._id,
      webhookSecretEncrypted: placeholder('LEAK-WEBHOOK'),
    });
    const connection = await ConnectionModel.create({
      userId: user._id,
      botId: strategy._id,
      account: connectionAccountFixture({
        label: 'My BTC account',
        apiKeyEncrypted: placeholder(LEAK.keyCiphertext),
        apiSecretEncrypted: placeholder(LEAK.secretCiphertext),
      }),
    });
    await ConnectionModel.create({
      userId: stranger._id,
      botId: strategy._id,
      account: connectionAccountFixture({ label: LEAK.strangerLabel }),
    });
    await OrderModel.create({
      signalId: new Types.ObjectId(),
      connectionId: connection._id,
      userId: user._id,
      ...orderContextFixture(),
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      clientOrderId: 'order-1',
      error: LEAK.orderError,
      exchangeResponse: { raw: LEAK.exchangeResponse },
    });
    await ConsentModel.create([
      {
        userId: user._id,
        document: 'terms',
        version: '2026-10-10',
        via: 'register',
        ip: '203.0.113.7',
        userAgent: 'Mine',
      },
      {
        userId: user._id,
        document: 'risk',
        version: '2026-10-10',
        via: 'bot_start',
        connectionId: connection._id,
        strategyId: strategy._id,
        exchange: 'binance',
        ip: '203.0.113.7',
        userAgent: 'Mine',
      },
      {
        userId: stranger._id,
        document: 'terms',
        version: '2026-10-10',
        via: 'register',
        ip: LEAK.strangerIp,
        userAgent: LEAK.strangerUserAgent,
      },
    ]);
    await AuditLogModel.create([
      // Someone who only tried the account: logged under the account's id, with their own address.
      {
        actorUserId: user._id,
        action: 'auth.login',
        outcome: 'failure',
        ip: LEAK.attackerIp,
        userAgent: LEAK.attackerUserAgent,
      },
      {
        actorUserId: user._id,
        action: 'account.password_change',
        ip: '203.0.113.7',
        userAgent: 'Mine',
        metadata: { note: LEAK.auditMetadata },
      },
      {
        actorUserId: stranger._id,
        action: 'account.password_change',
        ip: LEAK.strangerIp,
        userAgent: LEAK.strangerUserAgent,
      },
    ]);
    const [ownMessage, , strangerOwnMessage] = await ContactMessageModel.create([
      // The account's own message, handled by the operator (who is not the person's business).
      {
        userId: user._id,
        topic: 'bots',
        message: 'MY-OWN-MESSAGE-TEXT',
        state: 'handled',
        handledAt: new Date('2026-10-12T10:00:00.000Z'),
        handledBy: stranger._id,
        activityAt: new Date('2026-10-11T10:00:00.000Z'),
        lastReplyBy: 'support',
        readAt: new Date('2026-10-11T11:00:00.000Z'),
      },
      // A visitor typed this person's address: nobody proved it is theirs, so it is not in their file.
      { email: EMAIL, topic: 'account', message: LEAK.visitorMessage },
      { userId: stranger._id, topic: 'other', message: LEAK.strangerMessage },
    ]);
    // The conversation of the account's message - the person's line and the support's answer - and a stranger's.
    await ContactReplyModel.create([
      { messageId: ownMessage!._id, userId: user._id, author: 'person', text: 'MY-OWN-REPLY' },
      {
        messageId: ownMessage!._id,
        userId: user._id,
        author: 'support',
        text: 'THE-SUPPORT-ANSWER',
        operatorId: stranger._id,
      },
      {
        messageId: strangerOwnMessage!._id,
        userId: stranger._id,
        author: 'person',
        text: LEAK.strangerReply,
      },
    ]);
    await EmailVerificationTokenModel.create({
      userId: user._id,
      tokenHash: 'f'.repeat(64),
      email: EMAIL,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const secret = await enableTwoFactorFor(user._id, env);
    await giveBackupCodesTo(user._id, env);

    const token = await askAndRead(cookie, EMAIL, { twoFactorCode: totpNow(secret) });
    const res = await download(cookie, token);
    expect(res.status).toBe(200);
    return {
      user,
      stranger,
      connection,
      strategy,
      body: res.body as Record<string, unknown>,
      text: JSON.stringify(res.body),
    };
  };

  it('has the account, and says whether it has a password - never the hash', async () => {
    const { user, body, text } = await fullAccount();
    const stored = await UserModel.findById(user._id).select(
      '+passwordHash +twoFactorSecret +twoFactorBackupCodes',
    );

    expect(Object.keys(body.account as object).sort()).toEqual(
      [
        'createdAt',
        'displayName',
        'email',
        'emailVerified',
        'googleId',
        'hasPassword',
        'hideAmounts',
        'id',
        'lastLoginAt',
        'privacyVersion',
        'role',
        'status',
        'termsVersion',
        'twoFactorEnabled',
        'updatedAt',
      ].sort(),
    );
    expect(body.account).toMatchObject({
      email: EMAIL,
      displayName: 'Shalom',
      googleId: 'google-sub-1',
      hasPassword: true,
      twoFactorEnabled: true,
      id: user._id.toHexString(),
    });
    // Every credential the account holds, by value.
    expect(text).not.toContain(stored!.passwordHash!);
    expect(text).not.toContain(stored!.twoFactorSecret!.ciphertext);
    for (const hash of stored!.twoFactorBackupCodes ?? []) expect(text).not.toContain(hash);
  });

  it('says there is no password for an account that signed in with Google only', async () => {
    await makeUser({ passwordHash: undefined, googleId: 'google-sub-2' });
    // No password to sign in with: a session is made the way Google sign-in makes one.
    const { createAuthService } = await import('../../auth/auth.service.js');
    const sessions = createAuthService({ env, logger: createTestLogger(env) });
    const user = await UserModel.findOne({ email: EMAIL });
    const issued = await sessions.issueSession(user!, { ip: '203.0.113.7', userAgent: 'Mine' });
    const cookie = `at=${issued.accessToken}`;

    const res = await download(cookie, await askAndRead(cookie));
    expect(res.status).toBe(200);
    expect(res.body.account.hasPassword).toBe(false);
    expect(res.body.account.googleId).toBe('google-sub-2');
  });

  it('has every section, in a fixed shape', async () => {
    const { body } = await fullAccount();
    expect(Object.keys(body)).toEqual([
      'about',
      'generatedAt',
      'truncated',
      'account',
      'bots',
      'orders',
      'proposals',
      'consents',
      'devices',
      'securityLog',
      'emailLinks',
      'messages',
      'replies',
    ]);
  });

  it('has a section for each collection, empty when there is nothing', async () => {
    await makeUser();
    const cookie = await signIn();
    const res = await download(cookie, await askAndRead(cookie));

    expect(res.body.bots).toEqual([]);
    expect(res.body.orders).toEqual([]);
    expect(res.body.consents).toEqual([]);
    expect(res.body.messages).toEqual([]);
    expect(res.body.replies).toEqual([]);
    expect(res.body.devices).toHaveLength(1);
    expect(res.body.emailLinks).toHaveLength(1);
  });

  it('gives back the messages the account wrote - not a visitor’s with the same address, not another’s', async () => {
    const { body, text } = await fullAccount();
    const messages = body.messages as Record<string, unknown>[];
    expect(messages).toHaveLength(1);
    expect(Object.keys(messages[0]!).sort()).toEqual(
      [
        'activityAt',
        'createdAt',
        'handledAt',
        'id',
        'lastReplyBy',
        'message',
        'readAt',
        'state',
        'topic',
      ].sort(),
    );
    expect(messages[0]).toMatchObject({
      topic: 'bots',
      message: 'MY-OWN-MESSAGE-TEXT',
      state: 'handled',
      handledAt: '2026-10-12T10:00:00.000Z',
    });
    // The address typed by a visitor is unproven; the operator who handled it is not the person's data.
    expect(text).not.toContain(LEAK.visitorMessage);
    expect(text).not.toContain(LEAK.strangerMessage);
  });

  it('gives back the conversation of the account - its own lines and the support’s answers - and never who answered', async () => {
    const { body, text, stranger } = await fullAccount();
    const messages = body.messages as Record<string, unknown>[];
    const replies = body.replies as Record<string, unknown>[];
    expect(replies).toHaveLength(2);
    for (const reply of replies) {
      expect(Object.keys(reply).sort()).toEqual(
        ['author', 'createdAt', 'messageId', 'text'].sort(),
      );
      // The reply points at its message by the id the message carries in the same file.
      expect(reply['messageId']).toBe(messages[0]!['id']);
    }
    // Written in the same moment, so their order is not the point: who wrote which is.
    expect(
      replies.map((reply) => `${String(reply['author'])}:${String(reply['text'])}`).sort(),
    ).toEqual(['person:MY-OWN-REPLY', 'support:THE-SUPPORT-ANSWER']);
    // The operator who answered is the security log's, not the person's: their id is nowhere in the file.
    expect(text).not.toContain(stranger._id.toHexString());
    expect(text).not.toContain(LEAK.strangerReply);
  });

  it('lists the bots with the name of their strategy, and no exchange credential', async () => {
    const { body, text, connection, strategy } = await fullAccount();
    const bots = body.bots as Record<string, unknown>[];

    expect(bots).toHaveLength(1);
    expect(bots[0]).toMatchObject({
      id: connection._id.toHexString(),
      botId: strategy._id.toHexString(),
      strategy: { key: 'btc-daily', name: 'BTC daily' },
      status: 'active',
      account: {
        exchange: 'binance',
        label: 'My BTC account',
        permissions: { canTrade: true, canWithdraw: false },
      },
    });
    expect(Object.keys(bots[0]!['account'] as object)).not.toContain('apiKeyEncrypted');
    expect(Object.keys(bots[0]!['account'] as object)).not.toContain('apiSecretEncrypted');
    expect(text).not.toContain(LEAK.keyCiphertext);
    expect(text).not.toContain(LEAK.secretCiphertext);
    expect(text).not.toContain('LEAK-WEBHOOK');
  });

  it('lists the orders without the diagnostic text or the exchange’s raw reply', async () => {
    const { body, text } = await fullAccount();
    const orders = body.orders as Record<string, unknown>[];

    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ symbol: 'BTCUSDT', side: 'buy', clientOrderId: 'order-1' });
    expect(text).not.toContain(LEAK.orderError);
    expect(text).not.toContain(LEAK.exchangeResponse);
  });

  it('lists the consents with the proof of the risk disclosure', async () => {
    const { body, connection } = await fullAccount();
    const consents = body.consents as Record<string, unknown>[];

    expect(consents.map((c) => c['document']).sort()).toEqual(['risk', 'terms']);
    expect(consents.find((c) => c['document'] === 'risk')).toMatchObject({
      via: 'bot_start',
      connectionId: connection._id.toHexString(),
      ip: '203.0.113.7',
    });
  });

  it('lists the devices without anything that could sign in', async () => {
    const { user, body, text } = await fullAccount();
    const devices = body.devices as Record<string, unknown>[];

    expect(devices.length).toBeGreaterThan(0);
    for (const device of devices) {
      expect(Object.keys(device).sort()).toEqual(
        ['createdAt', 'expiresAt', 'ip', 'signedInAt', 'userAgent']
          .filter((k) => k in device)
          .sort(),
      );
    }
    for (const session of await RefreshSessionModel.find({ userId: user._id })) {
      expect(text).not.toContain(session.tokenHash);
      expect(text).not.toContain(session.familyId);
    }
  });

  it('lists the security log without its free-form detail, and without any address or browser', async () => {
    const { body, text } = await fullAccount();
    const log = body.securityLog as Record<string, unknown>[];

    expect(log.some((entry) => entry['action'] === 'account.password_change')).toBe(true);
    for (const entry of log) {
      expect(Object.keys(entry)).not.toContain('metadata');
      expect(Object.keys(entry)).not.toContain('ip');
      expect(Object.keys(entry)).not.toContain('userAgent');
    }
    expect(text).not.toContain(LEAK.auditMetadata);
    // The attempt of a stranger is in the person's log as an event, never with who made it.
    expect(
      log.some((entry) => entry['action'] === 'auth.login' && entry['outcome'] === 'failure'),
    ).toBe(true);
    expect(text).not.toContain(LEAK.attackerIp);
    expect(text).not.toContain(LEAK.attackerUserAgent);
  });

  it('gives the newest 5,000 entries of the log and says it was cut', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    const start = Date.now() - 1_000_000;
    await AuditLogModel.insertMany(
      Array.from({ length: 5_001 }, (_, i) => ({
        actorUserId: user._id,
        action: `test.event-${String(i)}`,
        createdAt: new Date(start + i),
      })),
      { ordered: false },
    );

    const res = await download(cookie, await askAndRead(cookie));

    expect(res.status).toBe(200);
    expect(res.body.truncated).toEqual(['securityLog']);
    const actions = (res.body.securityLog as { action: string }[]).map((e) => e.action);
    expect(actions).toHaveLength(5_000);
    // The oldest is the one that went; the rest are in the order they happened.
    expect(actions).not.toContain('test.event-0');
    expect(actions).toContain('test.event-5000');
  });

  it('caps every list, not only the log - the newest rows of the consents are kept', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    const start = Date.now() - 10_000_000;
    await ConsentModel.insertMany(
      Array.from({ length: DEFAULT_ROW_LIMIT + 1 }, (_, i) => ({
        userId: user._id,
        document: 'risk',
        version: '2026-10-10',
        via: 'bot_start',
        connectionId: new Types.ObjectId(),
        ip: '203.0.113.7',
        userAgent: `ua-${String(i)}`,
        createdAt: new Date(start + i),
      })),
      { ordered: false },
    );

    const res = await download(cookie, await askAndRead(cookie));

    expect(res.status).toBe(200);
    expect(res.body.truncated).toEqual(['consents']);
    const agents = (res.body.consents as { userAgent: string }[]).map((c) => c.userAgent);
    expect(agents).toHaveLength(DEFAULT_ROW_LIMIT);
    expect(agents).not.toContain('ua-0');
    expect(agents).toContain(`ua-${String(DEFAULT_ROW_LIMIT)}`);
  }, 60_000);

  it('says nothing was cut when nothing was', async () => {
    await makeUser();
    const cookie = await signIn();
    const res = await download(cookie, await askAndRead(cookie));
    expect(res.body.truncated).toEqual([]);
  });

  it('lists the links that were sent, without their stored form', async () => {
    const { body, text } = await fullAccount();
    const links = body.emailLinks as Record<string, unknown>[];

    expect(links.map((l) => l['kind']).sort()).toEqual(['data_export', 'verify_email']);
    for (const link of links) expect(Object.keys(link)).not.toContain('tokenHash');
    expect(text).not.toContain('f'.repeat(64));
    for (const row of await DataExportTokenModel.find({}))
      expect(text).not.toContain(row.tokenHash);
  });

  it('holds nothing of any other account', async () => {
    const { text, stranger } = await fullAccount();

    expect(text).not.toContain(OTHER);
    expect(text).not.toContain(stranger._id.toHexString());
    for (const marker of [LEAK.strangerLabel, LEAK.strangerIp, LEAK.strangerUserAgent]) {
      expect(text).not.toContain(marker);
    }
  });
});
