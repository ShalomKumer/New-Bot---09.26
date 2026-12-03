import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { loadEncryptionKey } from '../../../platform/crypto/secret-box.js';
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
import { AddressClaimModel } from '../../auth/address-claim/address-claim.model.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { AddPasswordGrantModel } from '../../auth/add-password/grant.model.js';
import { EmailVerificationTokenModel } from '../../auth/email-verification/email-verification-token.model.js';
import { hashPassword } from '../../auth/password/password.js';
import { PasswordResetTokenModel } from '../../auth/password-reset/password-reset-token.model.js';
import { RefreshSessionModel } from '../../auth/session/refresh-session.model.js';
import { TwoFactorChallengeModel } from '../../auth/two-factor/challenge.model.js';
import { BotModel } from '../../bots/bot.model.js';
import { ConnectionModel } from '../../connections/connection.model.js';
import { ContactMessageModel } from '../../contact/contact-message.model.js';
import { ContactReplyModel } from '../../contact/contact-reply.model.js';
import { MailOutboxModel } from '../../mail-outbox/outbox.model.js';
import { ConsentModel } from '../../legal/consent.model.js';
import { OrderModel } from '../../orders/order.model.js';
import { ProposalModel } from '../../proposals/proposal.model.js';
import { UserModel } from '../../users/user.model.js';
import { DataExportTokenModel } from '../data-export/data-export-token.model.js';
import { EmailChangeTokenModel } from '../email-change/email-change-token.model.js';
import { EmailChangeUndoTokenModel } from '../email-change/email-change-undo-token.model.js';
import { PERSONAL_DATA_MAP } from '../data-export/personal-data-map.js';
import {
  closeAccount,
  emailFingerprint,
  eraseAccountData,
  finishClosingAccounts,
} from './account-erasure.js';
import { ClosedAccountModel } from './closed-account.model.js';
import { DeleteAccountTokenModel } from './delete-account-token.model.js';
import { DELETE_ACCOUNT_COOLDOWN_SECONDS } from './delete-account.service.js';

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
const TOKEN_PATTERN = /account\/delete\?token=([A-Za-z0-9_-]{43})/;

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
    .post('/api/account/delete')
    .set('Cookie', cookie)
    .send(body as object);
const confirm = (cookie: string, token: string) =>
  request(app).post('/api/account/delete/confirm').set('Cookie', cookie).send({ token });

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
        deleteAccountSentAt: new Date(Date.now() - (DELETE_ACCOUNT_COOLDOWN_SECONDS + 1) * 1000),
      },
    },
  );

describe('POST /api/account/delete', () => {
  it('needs a session', async () => {
    const res = await request(app).post('/api/account/delete').send({});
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

  it('emails a single-use link to the account’s own address, deletes nothing, and says where it went', async () => {
    const user = await makeUser();
    const res = await ask(await signIn());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sentTo: EMAIL });
    expect(res.headers['cache-control']).toBe('no-store');
    const mail = mailTo(EMAIL);
    expect(mail.text).toContain(`${env.WEB_APP_URL.replace(/\/+$/, '')}/account/delete?token=`);
    expect(mail.html).toContain('/account/delete?token=');
    // Only the hash of the link is stored.
    const stored = await DeleteAccountTokenModel.findOne({ userId: user._id });
    expect(stored?.tokenHash).toBe(
      (await import('../../../platform/crypto/random-token.js')).sha256Hex(tokenIn(mail)),
    );
    expect(JSON.stringify(stored)).not.toContain(tokenIn(mail));
    expect((await UserModel.findById(user._id))?.status).toBe('active');
    await waitForAuditEntry({ action: 'account.delete_request', actorUserId: user._id });
  });

  it('refuses a body that is not what the page sends', async () => {
    await makeUser();
    const cookie = await signIn();
    for (const body of [{ email: 'x@y.com' }, { twoFactorCode: 123456 }, { twoFactorCode: '' }]) {
      expect((await ask(cookie, body)).status).toBe(400);
    }
    expect(mailer.sent).toHaveLength(0);
  });

  it('makes the second request of the same minute wait, with one mail only', async () => {
    await makeUser();
    const cookie = await signIn();
    expect((await ask(cookie)).status).toBe(200);

    const again = await ask(cookie);
    expect(again.status).toBe(429);
    expect(again.body.error.code).toBe('DELETE_ACCOUNT_COOLDOWN');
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

    expect(second).not.toBe(first);
    expect((await confirm(cookie, first)).status).toBe(400);
    expect((await confirm(cookie, second)).status).toBe(200);
  });

  it('keeps the link the person already had when the mail for a newer one does not leave', async () => {
    await makeUser();
    const cookie = await signIn();
    const first = await askAndRead(cookie);
    await skipCooldown();
    mailer.clear();
    mailer.failWith(new Error('smtp down'));

    const res = await ask(cookie);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('EMAIL_NOT_SENT');
    expect(await DeleteAccountTokenModel.countDocuments()).toBe(1);
    mailer.failWith(null);
    expect((await confirm(cookie, first)).status).toBe(200);
  });

  it('gives the minute back when the mail does not leave, and keeps no link', async () => {
    await makeUser();
    const cookie = await signIn();
    mailer.failWith(new Error('smtp down'));

    expect((await ask(cookie)).status).toBe(503);
    expect(await DeleteAccountTokenModel.countDocuments()).toBe(0);
    mailer.failWith(null);
    expect((await ask(cookie)).status).toBe(200);
  });

  it('is closed to an admin - there must always be somebody to run the site', async () => {
    await makeUser({ role: 'admin' });
    const res = await ask(await signIn());
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ADMIN_ACCOUNT_NOT_DELETABLE');
    expect(mailer.sent).toHaveLength(0);
    await waitForAuditEntry({ action: 'account.delete_request', 'metadata.reason': 'admin' });
  });

  describe('while the "this was not me" link of an address change is live', () => {
    const undoLink = (overrides: Record<string, unknown> = {}, userId?: Types.ObjectId) =>
      EmailChangeUndoTokenModel.create({
        userId: userId ?? new Types.ObjectId(),
        tokenHash: 'a'.repeat(64),
        restoreEmail: 'old@example.com',
        hadGoogle: false,
        expiresAt: new Date(Date.now() + 60_000),
        ...overrides,
      });

    it('is closed - whoever holds a stolen session must not take the owner’s way back away', async () => {
      const user = await makeUser();
      await undoLink({}, user._id);

      const res = await ask(await signIn());
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_CHANGE_UNDO_PENDING');
      expect(mailer.sent).toHaveLength(0);
      await waitForAuditEntry({
        action: 'account.delete_request',
        'metadata.reason': 'email_change_undo_pending',
      });
    });

    it('opens again when the link expired, or was used', async () => {
      const user = await makeUser();
      await undoLink({ expiresAt: new Date(Date.now() - 1000) }, user._id);
      expect((await ask(await signIn())).status).toBe(200);

      await skipCooldown();
      await EmailChangeUndoTokenModel.deleteMany({});
      await undoLink({ usedAt: new Date() }, user._id);
      expect((await ask(await signIn())).status).toBe(200);
    });

    it('is not closed by the link of another account', async () => {
      await makeUser();
      await undoLink();
      expect((await ask(await signIn())).status).toBe(200);
    });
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
      expect((await ask(cookie, { twoFactorCode: code })).status).toBe(400);
    });
  });
});

describe('POST /api/account/delete/confirm', () => {
  it('needs a session', async () => {
    const res = await request(app)
      .post('/api/account/delete/confirm')
      .send({ token: 'a'.repeat(43) });
    expect(res.status).toBe(401);
  });

  it('refuses a token that is not the shape of one, and one nobody was given - the account stays', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    for (const token of ['', 'short', 'a'.repeat(44), 'a'.repeat(42) + '!']) {
      expect((await confirm(cookie, token)).status).toBe(400);
    }
    const unknown = await confirm(cookie, 'A'.repeat(43));
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('INVALID_DELETE_ACCOUNT_TOKEN');
    await waitForAuditEntry({ action: 'account.delete', outcome: 'failure' });
    expect((await UserModel.findById(user._id))?.status).toBe('active');
  });

  it('refuses a body with anything else in it', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    const res = await request(app)
      .post('/api/account/delete/confirm')
      .set('Cookie', cookie)
      .send({ token, userId: 'x' });
    expect(res.status).toBe(400);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
  });

  it('deletes the account, ends the browser’s session, and says goodbye with a reminder about the exchange', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    mailer.clear();

    const res = await confirm(cookie, token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers['cache-control']).toBe('no-store');
    // The browser is told to forget its cookies.
    const cleared = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(cleared).toMatch(/(^|\n)at=;/);
    expect(cleared).toMatch(/(^|\n)rt=;/);
    expect(await UserModel.findById(user._id)).toBeNull();
    // Nothing opens any more: not the old session, not a new sign-in.
    expect((await request(app).get('/api/account').set('Cookie', cookie)).status).toBe(401);
    expect(
      (await request(app).post('/api/auth/login').send({ email: EMAIL, password: PASSWORD }))
        .status,
    ).toBe(401);

    const goodbye = mailTo(EMAIL);
    expect(goodbye.subject).toBe('החשבון נמחק');
    expect(goodbye.text).toContain('פוזיציות');
    expect(goodbye.text).toContain('מפתח ה-API');
    await waitForAuditEntry({
      action: 'account.delete',
      outcome: 'success',
      actorUserId: user._id,
    });
  });

  it('a mail that does not leave does not undo the deletion', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    mailer.failWith(new Error('smtp down'));

    expect((await confirm(cookie, token)).status).toBe(200);
    expect(await UserModel.findById(user._id)).toBeNull();
  });

  it('gives the link back when the claim itself could not be written - nothing was claimed', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    vi.spyOn(UserModel, 'findOneAndUpdate').mockRejectedValueOnce(
      new Error('primary stepped down'),
    );

    expect((await confirm(cookie, token)).status).toBe(500);
    expect((await UserModel.findById(user._id))?.status).toBe('active');

    // The same link works again.
    expect((await confirm(cookie, token)).status).toBe(200);
    expect(await UserModel.findById(user._id)).toBeNull();
  });

  it('frees the address and the Google account for a new registration', async () => {
    await makeUser({ googleId: 'google-sub-1' });
    const cookie = await signIn();
    expect((await confirm(cookie, await askAndRead(cookie))).status).toBe(200);

    const again = await makeUser({ googleId: 'google-sub-1' });
    expect(again.email).toBe(EMAIL);
  });

  it('works once: of several redemptions together, one deletes', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);

    const results = await Promise.all([
      confirm(cookie, token),
      confirm(cookie, token),
      confirm(cookie, token),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(
      results.filter((r) => r.status !== 200).every((r) => [400, 401].includes(r.status)),
    ).toBe(true);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(0);
  });

  it('does not work for another account, and neither account is touched', async () => {
    const owner = await makeUser();
    const stranger = await makeUser({ email: OTHER, displayName: 'Other' });
    const ownerCookie = await signIn();
    const strangerCookie = await signInAs(OTHER);
    const token = await askAndRead(ownerCookie);

    const res = await confirm(strangerCookie, token);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_DELETE_ACCOUNT_TOKEN');
    expect((await UserModel.findById(owner._id))?.status).toBe('active');
    expect((await UserModel.findById(stranger._id))?.status).toBe('active');
    await waitForAuditEntry({
      action: 'account.delete',
      outcome: 'failure',
      'metadata.reason': 'wrong_user',
    });

    // The refusal did not spend the owner's link.
    expect((await confirm(ownerCookie, token)).status).toBe(200);
    expect(await UserModel.findById(stranger._id)).not.toBeNull();
  });

  it('does not work after it expired', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    await DeleteAccountTokenModel.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

    expect((await confirm(cookie, token)).status).toBe(400);
    expect((await UserModel.findById(user._id))?.status).toBe('active');
    await waitForAuditEntry({
      action: 'account.delete',
      outcome: 'failure',
      'metadata.reason': 'expired',
    });
  });

  it('does not work once the sessions of the account ended', async () => {
    const user = await makeUser();
    const token = await askAndRead(await signIn());
    await UserModel.updateOne({ email: EMAIL }, { $inc: { sessionVersion: 1 } });

    expect((await confirm(await signIn(), token)).status).toBe(400);
    expect((await UserModel.findById(user._id))?.status).toBe('active');
  });

  it('does not work once the address changed', async () => {
    const user = await makeUser();
    const token = await askAndRead(await signIn());
    await UserModel.updateOne({ email: EMAIL }, { $set: { email: 'moved@example.com' } });

    expect((await confirm(await signInAs('moved@example.com'), token)).status).toBe(400);
    expect((await UserModel.findById(user._id))?.status).toBe('active');
  });

  it('does not work for an account that became an admin since - and the link is still good after', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    await UserModel.updateOne({ _id: user._id }, { $set: { role: 'admin' } });

    const res = await confirm(cookie, token);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ADMIN_ACCOUNT_NOT_DELETABLE');
    expect((await UserModel.findById(user._id))?.status).toBe('active');

    await UserModel.updateOne({ _id: user._id }, { $set: { role: 'user' } });
    expect((await confirm(cookie, token)).status).toBe(200);
  });

  it('does not work while the way back of an address change is open - and the link is still good after', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    await EmailChangeUndoTokenModel.create({
      userId: user._id,
      tokenHash: 'b'.repeat(64),
      restoreEmail: 'old@example.com',
      hadGoogle: false,
      expiresAt: new Date(Date.now() + 60_000),
    });

    const res = await confirm(cookie, token);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_CHANGE_UNDO_PENDING');
    expect((await UserModel.findById(user._id))?.status).toBe('active');

    await EmailChangeUndoTokenModel.deleteMany({});
    expect((await confirm(cookie, token)).status).toBe(200);
  });
});

describe('when the account moves between the checks and the claim', () => {
  // The checks read the account; the claim is the write that closes it. An event in between must win.
  it.each([
    ['its sessions end', { $inc: { sessionVersion: 1 } }],
    ['its address changes', { $set: { email: 'moved@example.com' } }],
    ['it becomes an admin', { $set: { role: 'admin' } }],
  ])('leaves the account alone when %s', async (_name, change) => {
    const user = await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    const original = DeleteAccountTokenModel.findOneAndUpdate.bind(DeleteAccountTokenModel);
    vi.spyOn(DeleteAccountTokenModel, 'findOneAndUpdate').mockImplementation(((
      ...args: Parameters<typeof original>
    ) =>
      (async () => {
        await UserModel.updateOne({ _id: user._id }, change);
        return original(...args);
      })()) as never);

    const res = await confirm(cookie, token);

    expect(res.status).toBe(400);
    const after = await UserModel.findById(user._id);
    expect(after?.status).toBe('active');
    await waitForAuditEntry({
      action: 'account.delete',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
  });
});

describe('what is erased, and what is kept', () => {
  const LEAK = {
    keyCiphertext: Buffer.from('LEAK-API-KEY-mine').toString('base64'),
    secretCiphertext: Buffer.from('LEAK-API-SECRET-mine').toString('base64'),
    googleId: 'google-sub-LEAK',
    name: 'Leak Name',
  } as const;
  const placeholder = (ciphertext: string) => ({ v: 1, iv: 'aXY=', ciphertext, tag: 'dGFn' });
  const hash = (tag: string) => tag.padEnd(64, '0');
  const soon = () => new Date(Date.now() + 60_000);

  /** A row in every collection that is erased with an account, for one account. */
  const seedFor = async (userId: Types.ObjectId, email: string, tag: string) => {
    const strategy = await BotModel.findOne({ key: 'btc-daily' });
    const connection = await ConnectionModel.create({
      userId,
      botId: strategy!._id,
      account: connectionAccountFixture({
        // Each account's own marker: the stranger's must still be there after the other is erased.
        apiKeyEncrypted: placeholder(Buffer.from(`LEAK-API-KEY-${tag}`).toString('base64')),
        apiSecretEncrypted: placeholder(Buffer.from(`LEAK-API-SECRET-${tag}`).toString('base64')),
      }),
    });
    await OrderModel.create({
      signalId: new Types.ObjectId(),
      connectionId: connection._id,
      userId,
      ...orderContextFixture(),
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      clientOrderId: `order-${tag}`,
    });
    await ProposalModel.create({
      signalId: new Types.ObjectId(),
      connectionId: connection._id,
      userId,
      strategyId: strategy!._id,
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      price: '45000.5',
      accountExchangeUid: `uid-${tag}`,
      network: 'testnet',
      accountLabel: 'BTC sub-account',
      signalReceivedAt: new Date('2026-01-01T10:00:00Z'),
      warnAt: new Date('2026-01-01T10:30:00Z'),
      expiresAt: new Date('2026-01-02T10:00:00Z'),
    });
    await EmailVerificationTokenModel.create({
      userId,
      tokenHash: hash(`v${tag}`),
      email,
      expiresAt: soon(),
    });
    await PasswordResetTokenModel.create({
      userId,
      tokenHash: hash(`p${tag}`),
      email,
      expiresAt: soon(),
    });
    await EmailChangeTokenModel.create({
      userId,
      tokenHash: hash(`c${tag}`),
      fromEmail: email,
      newEmail: `new-${email}`,
      sessionVersion: 0,
      expiresAt: soon(),
    });
    // Spent, so that it does not hold the deletion back (a live one would).
    await EmailChangeUndoTokenModel.create({
      userId,
      tokenHash: hash(`u${tag}`),
      restoreEmail: email,
      hadGoogle: false,
      expiresAt: soon(),
      usedAt: new Date(),
    });
    await DataExportTokenModel.create({
      userId,
      tokenHash: hash(`e${tag}`),
      email,
      sessionVersion: 0,
      expiresAt: soon(),
    });
    await AddPasswordGrantModel.create({
      userId,
      tokenHash: hash(`g${tag}`),
      sessionVersion: 0,
      expiresAt: soon(),
    });
    await TwoFactorChallengeModel.create({
      userId,
      tokenHash: hash(`t${tag}`),
      sessionVersion: 0,
      expiresAt: soon(),
    });
    // A mail the engine owes this person (ADR-8): it names them by id and holds no address, and it goes with the account.
    await MailOutboxModel.create({
      kind: 'strategy_reactivated',
      userId,
      key: `strategy_reactivated:${new Types.ObjectId().toString()}:${tag}`,
      subjectId: new Types.ObjectId(),
      strategyName: 'a strategy',
      occurredAt: new Date(),
      nextAttemptAt: new Date(),
    });
    await DeleteAccountTokenModel.create({
      userId,
      tokenHash: hash(`d${tag}`),
      email,
      sessionVersion: 0,
      expiresAt: soon(),
    });
    const [fromAccount] = await ContactMessageModel.create([
      // Written while signed in, and by a visitor who typed the address (before the account existed, say).
      { userId, topic: 'bots', message: `message from the account ${tag}` },
      { email, topic: 'account', message: `message from a visitor with the address ${tag}` },
    ]);
    // Its conversation: the support's answer is the person's too, and goes with the account.
    await ContactReplyModel.create({
      messageId: fromAccount!._id,
      userId,
      author: 'support',
      text: `the support's answer ${tag}`,
      operatorId: new Types.ObjectId(),
    });
    await ConsentModel.create([
      { userId, document: 'terms', version: '2026-10-10', via: 'register', ip: '203.0.113.7' },
      {
        userId,
        document: 'risk',
        version: '2026-10-10',
        via: 'bot_start',
        connectionId: connection._id,
        strategyId: strategy!._id,
        exchange: 'binance',
      },
    ]);
    await AuditLogModel.create([
      { actorUserId: userId, action: 'account.password_change', ip: '203.0.113.7' },
      { actorUserId: userId, action: 'connection.create', targetId: connection._id.toString() },
      // The entries whose free-form detail holds an address, as the services write them.
      {
        actorUserId: userId,
        action: 'account.email_change',
        metadata: { from: email, to: `new-${email}` },
      },
      {
        actorUserId: userId,
        action: 'account.email_change_undo',
        metadata: { from: `new-${email}`, to: email, googleUnlinked: true },
      },
      {
        actorUserId: userId,
        action: 'auth.email_corrected',
        metadata: { from: `typo-${email}`, to: email },
      },
      {
        actorUserId: userId,
        action: 'connection.account_switch',
        metadata: { fromExchangeUid: `old-uid-${tag}`, toExchangeUid: `new-uid-${tag}` },
      },
    ]);
  };

  /** How many rows of each collection the map knows belong to the account. */
  const rowsOf = async (userId: Types.ObjectId) => {
    const counts: Record<string, number> = {};
    for (const [name, rule] of Object.entries(PERSONAL_DATA_MAP)) {
      if (rule.kind === 'operator' || rule.kind === 'pre-account') continue;
      counts[name] = await mongoose.models[name]!.countDocuments({ [rule.ownedBy]: userId });
    }
    return counts;
  };

  const everythingStored = async (): Promise<string> => {
    const parts: string[] = [];
    for (const model of Object.values(mongoose.models)) {
      // The driver's own read: nothing a schema hides (`select: false`) is left out.
      parts.push(JSON.stringify(await model.collection.find({}).toArray()));
    }
    return parts.join('\n');
  };

  const setup = async () => {
    const user = await makeUser({ googleId: LEAK.googleId, displayName: LEAK.name });
    const stranger = await makeUser({ email: OTHER, displayName: 'Other' });
    await BotModel.create({
      key: 'btc-daily',
      name: 'BTC daily',
      symbol: 'BTCUSDT',
      timeframe: '1D',
      createdBy: stranger._id,
      webhookSecretEncrypted: placeholder('LEAK-WEBHOOK'),
    });
    const cookie = await signIn();
    await signInAs(OTHER);
    await seedFor(user._id, EMAIL, 'mine');
    await seedFor(stranger._id, OTHER, 'theirs');
    return { user, stranger, cookie };
  };

  it('erases what the map says to erase, keeps what it says to keep, and touches no other account', async () => {
    const { user, stranger, cookie } = await setup();
    const token = await askAndRead(cookie);
    mailer.clear();
    const mineBefore = await rowsOf(user._id);
    const theirsBefore = await rowsOf(stranger._id);

    for (const [name, rule] of Object.entries(PERSONAL_DATA_MAP)) {
      if (rule.kind === 'operator' || rule.kind === 'evidence' || rule.kind === 'pre-account')
        continue;
      // A collection with no row here would pass this test without proving anything: seed it.
      expect(mineBefore[name], `seed a row of ${name} for the account`).toBeGreaterThan(0);
      expect(theirsBefore[name], `seed a row of ${name} for the stranger`).toBeGreaterThan(0);
    }

    expect((await confirm(cookie, token)).status).toBe(200);

    const mineAfter = await rowsOf(user._id);
    expect(await rowsOf(stranger._id)).toEqual({ ...theirsBefore, ClosedAccount: 0 });
    for (const [name, rule] of Object.entries(PERSONAL_DATA_MAP)) {
      if (rule.kind === 'operator') continue;
      if (rule.kind === 'security-state' || (rule.kind === 'person' && rule.onDelete.erase)) {
        expect(mineAfter[name], `${name} is erased`).toBe(0);
      } else if (rule.kind === 'person') {
        // Kept: the consents, and the log (which also gained the deletion itself).
        expect(mineAfter[name], `${name} is kept`).toBeGreaterThanOrEqual(mineBefore[name]!);
      }
    }
    expect(mineAfter['Consent']).toBe(2);
    expect(mineAfter['ClosedAccount']).toBe(1);
  });

  it('leaves no secret, address or name of the person anywhere in the database', async () => {
    const { cookie } = await setup();
    const token = await askAndRead(cookie);
    expect(await everythingStored()).toContain(LEAK.keyCiphertext);

    expect((await confirm(cookie, token)).status).toBe(200);

    const left = await everythingStored();
    for (const marker of [
      LEAK.keyCiphertext,
      LEAK.secretCiphertext,
      LEAK.googleId,
      LEAK.name,
      EMAIL,
    ]) {
      expect(left, marker).not.toContain(marker);
    }
    // The other account is whole, its keys included.
    expect(left).toContain(OTHER);
    expect(left).toContain(Buffer.from('LEAK-API-KEY-theirs').toString('base64'));
  });

  it('keeps a fingerprint of the address - to connect a later claim to the evidence - and never the address', async () => {
    const { user, stranger, cookie } = await setup();
    const token = await askAndRead(cookie);
    const before = Date.now();

    expect((await confirm(cookie, token)).status).toBe(200);

    const rows = await ClosedAccountModel.find({}).lean();
    expect(rows).toHaveLength(1);
    const key = loadEncryptionKey(env.ENCRYPTION_KEY);
    expect(rows[0]).toMatchObject({
      userId: user._id,
      emailFingerprint: emailFingerprint(key, EMAIL),
    });
    expect(rows[0]!.closedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(rows[0]!.emailFingerprint).not.toBe(emailFingerprint(key, OTHER));
    expect(JSON.stringify(rows)).not.toContain('shalom');
    expect(stranger._id.equals(rows[0]!.userId)).toBe(false);
  });

  it('keeps the evidence, and the record of the deletion itself', async () => {
    const { user, cookie } = await setup();
    const token = await askAndRead(cookie);
    expect((await confirm(cookie, token)).status).toBe(200);

    await waitForAuditEntry({
      action: 'account.delete',
      outcome: 'success',
      actorUserId: user._id,
    });
    expect(await ConsentModel.countDocuments({ userId: user._id })).toBe(2);
    expect(
      await AuditLogModel.countDocuments({
        actorUserId: user._id,
        action: 'account.password_change',
      }),
    ).toBe(1);
  });

  it('keeps the entries of an address change - without the addresses', async () => {
    const { user, cookie } = await setup();
    const token = await askAndRead(cookie);
    expect((await confirm(cookie, token)).status).toBe(200);

    for (const action of [
      'account.email_change',
      'account.email_change_undo',
      'auth.email_corrected',
    ]) {
      const entry = await AuditLogModel.findOne({ actorUserId: user._id, action }).lean();
      expect(entry, action).not.toBeNull();
      expect(entry!.metadata, action).not.toHaveProperty('from');
      expect(entry!.metadata, action).not.toHaveProperty('to');
    }
    // What else the entry said stays.
    const undo = await AuditLogModel.findOne({
      actorUserId: user._id,
      action: 'account.email_change_undo',
    }).lean();
    expect(undo!.metadata).toEqual({ googleUnlinked: true });
  });

  it('removes an address from the log whatever the action called it - the next entry that records one is covered too', async () => {
    const { user, cookie } = await setup();
    await AuditLogModel.create({
      actorUserId: user._id,
      action: 'something.new',
      metadata: {
        contact: 'someone@example.com',
        label: 'not an address',
        atSign: 'a@b',
        count: 3,
        flag: true,
        nested: { deeper: 'x@y.com' },
      },
    });
    const token = await askAndRead(cookie);
    expect((await confirm(cookie, token)).status).toBe(200);

    const entry = await AuditLogModel.findOne({
      actorUserId: user._id,
      action: 'something.new',
    }).lean();
    // Top-level addresses go; every other value stays (an address nested deeper is not looked for).
    expect(entry!.metadata).toEqual({
      label: 'not an address',
      atSign: 'a@b',
      count: 3,
      flag: true,
      nested: { deeper: 'x@y.com' },
    });
  });

  it('leaves the log of another account alone', async () => {
    const { stranger, cookie } = await setup();
    const token = await askAndRead(cookie);
    expect((await confirm(cookie, token)).status).toBe(200);

    const entry = await AuditLogModel.findOne({
      actorUserId: stranger._id,
      action: 'account.email_change',
    }).lean();
    expect(entry!.metadata).toEqual({ from: OTHER, to: `new-${OTHER}` });
  });

  it('keeps the exchange sub-account ids of a switch - on purpose: they settle which account a bot traded on', async () => {
    const { user, cookie } = await setup();
    const token = await askAndRead(cookie);
    expect((await confirm(cookie, token)).status).toBe(200);

    const entry = await AuditLogModel.findOne({
      actorUserId: user._id,
      action: 'connection.account_switch',
    }).lean();
    expect(entry!.metadata).toEqual({
      fromExchangeUid: 'old-uid-mine',
      toExchangeUid: 'new-uid-mine',
    });
  });
});

describe('a deletion that is cut off', () => {
  const placeholder = { v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' };

  const accountWithABot = async () => {
    const user = await makeUser();
    const strategy = await BotModel.create({
      key: 'btc-daily',
      name: 'BTC daily',
      symbol: 'BTCUSDT',
      timeframe: '1D',
      createdBy: new Types.ObjectId(),
      webhookSecretEncrypted: placeholder,
    });
    await ConnectionModel.create({
      userId: user._id,
      botId: strategy._id,
      account: connectionAccountFixture(),
    });
    return user;
  };

  it('leaves an account that can do nothing - and running it again finishes the job', async () => {
    const user = await accountWithABot();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    vi.spyOn(OrderModel, 'deleteMany').mockRejectedValueOnce(new Error('database hiccup'));

    const res = await confirm(cookie, token);
    // The person is told the account is closed and that nothing more is needed - not to try again.
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DELETION_IN_PROGRESS');
    const cleared = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(cleared).toMatch(/(^|\n)at=;/);
    expect(cleared).toMatch(/(^|\n)rt=;/);

    // Closed to everyone: no token, no sign-in, no refresh...
    const closing = await UserModel.findById(user._id);
    expect(closing?.status).toBe('closing');
    expect((await request(app).get('/api/account').set('Cookie', cookie)).status).toBe(401);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(login.status).toBe(403);
    // ...and the bots are already gone: they are the first thing erased.
    expect(await ConnectionModel.countDocuments({ userId: user._id })).toBe(0);
    await waitForAuditEntry({
      action: 'account.delete',
      outcome: 'failure',
      'metadata.reason': 'erase_failed',
    });

    // What `admin:finish-deletions` does.
    await closeAccount({
      userId: user._id,
      email: closing!.email,
      encryptionKey: loadEncryptionKey(env.ENCRYPTION_KEY),
      now: new Date(),
    });
    expect(await UserModel.findById(user._id)).toBeNull();
    expect(await ClosedAccountModel.countDocuments({ userId: user._id })).toBe(1);
  });

  it('erases the bots and their keys before anything else, and the account itself last', async () => {
    await accountWithABot();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    const bots = vi.spyOn(ConnectionModel, 'deleteMany');
    const orders = vi.spyOn(OrderModel, 'deleteMany');
    const sessions = vi.spyOn(RefreshSessionModel, 'deleteMany');
    const account = vi.spyOn(UserModel, 'deleteOne');

    expect((await confirm(cookie, token)).status).toBe(200);

    const first = (spy: { mock: { invocationCallOrder: number[] } }) =>
      Math.min(...spy.mock.invocationCallOrder);
    expect(first(bots)).toBeLessThan(first(orders));
    expect(first(bots)).toBeLessThan(first(sessions));
    expect(first(account)).toBeGreaterThan(first(orders));
    expect(first(account)).toBeGreaterThan(first(sessions));
  });

  it('takes the address out of the pre-account rows too: the claim link of the address goes with the account', async () => {
    const user = await makeUser();
    await AddressClaimModel.create({
      email: EMAIL,
      tokenHash: 'p'.repeat(64),
      sentAt: new Date(),
      expiresAt: new Date(Date.now() + 3600_000),
    });
    await AddressClaimModel.create({
      email: OTHER,
      tokenHash: 'q'.repeat(64),
      sentAt: new Date(),
      expiresAt: new Date(Date.now() + 3600_000),
    });
    const cookie = await signIn();
    expect((await confirm(cookie, await askAndRead(cookie))).status).toBe(200);

    expect(await UserModel.findById(user._id)).toBeNull();
    expect(await AddressClaimModel.countDocuments({ email: EMAIL })).toBe(0);
    // Somebody else's address is not touched.
    expect(await AddressClaimModel.countDocuments({ email: OTHER })).toBe(1);
  });

  it('takes out the messages a visitor wrote with the address too, and nobody else’s', async () => {
    const user = await makeUser();
    await ContactMessageModel.create([
      { email: EMAIL, topic: 'account', message: 'a visitor wrote this with the address' },
      { email: OTHER, topic: 'account', message: 'a visitor wrote this with another address' },
    ]);
    const cookie = await signIn();
    expect((await confirm(cookie, await askAndRead(cookie))).status).toBe(200);

    expect(await UserModel.findById(user._id)).toBeNull();
    expect(await ContactMessageModel.countDocuments({ email: EMAIL })).toBe(0);
    expect(await ContactMessageModel.countDocuments({ email: OTHER })).toBe(1);
  });

  it('sweeps the address BEFORE the account is gone - a step that fails after it can still be finished', async () => {
    const user = await makeUser();
    await ContactMessageModel.create({
      email: EMAIL,
      topic: 'account',
      message: 'with the address',
    });
    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'closing' } });
    const seenWhileAccountExists: boolean[] = [];
    const original = ContactMessageModel.deleteMany.bind(ContactMessageModel);
    const watch = vi.spyOn(ContactMessageModel, 'deleteMany').mockImplementation(((
      filter: unknown,
    ) => {
      if (typeof filter === 'object' && filter !== null && 'email' in filter) {
        return UserModel.exists({ _id: user._id }).then((exists) => {
          seenWhileAccountExists.push(exists !== null);
          return original(filter as never);
        });
      }
      return original(filter as never);
    }) as never);
    try {
      await closeAccount({
        userId: user._id,
        email: EMAIL,
        encryptionKey: loadEncryptionKey(env.ENCRYPTION_KEY),
        now: new Date(),
      });
    } finally {
      watch.mockRestore();
    }
    // The first sweep saw the account (the one before the erasure), the second did not.
    expect(seenWhileAccountExists).toEqual([true, false]);
    expect(await ContactMessageModel.countDocuments({ email: EMAIL })).toBe(0);
  });

  it('running the erasure twice changes nothing the second time', async () => {
    const user = await accountWithABot();
    const cookie = await signIn();
    expect((await confirm(cookie, await askAndRead(cookie))).status).toBe(200);
    const key = loadEncryptionKey(env.ENCRYPTION_KEY);

    await closeAccount({ userId: user._id, email: EMAIL, encryptionKey: key, now: new Date() });
    await closeAccount({ userId: user._id, email: EMAIL, encryptionKey: key, now: new Date() });
    expect(await ClosedAccountModel.countDocuments({ userId: user._id })).toBe(1);
  });

  it('never touches an account that is still active - not its bots, not its row, not even the evidence', async () => {
    const user = await accountWithABot();

    await expect(eraseAccountData(user._id)).rejects.toThrow(/not closing/);
    await expect(
      closeAccount({
        userId: user._id,
        email: EMAIL,
        encryptionKey: loadEncryptionKey(env.ENCRYPTION_KEY),
        now: new Date(),
      }),
    ).rejects.toThrow(/not closing/);

    expect(await UserModel.findById(user._id)).not.toBeNull();
    expect(await ConnectionModel.countDocuments({ userId: user._id })).toBe(1);
    expect(await ClosedAccountModel.countDocuments({ userId: user._id })).toBe(0);
  });

  it('refuses to erase by a field the schema does not have - a filter Mongoose would drop matches every row', async () => {
    const user = await makeUser();
    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'closing' } });
    const rule = PERSONAL_DATA_MAP['Order'] as { ownedBy: string };
    const original = rule.ownedBy;
    rule.ownedBy = 'noSuchField';
    try {
      await expect(eraseAccountData(user._id)).rejects.toThrow(/no field noSuchField/);
    } finally {
      rule.ownedBy = original;
    }
  });

  it('does not report a deletion as done when the account could not be deleted', async () => {
    const user = await makeUser();
    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'closing' } });
    vi.spyOn(UserModel, 'deleteOne').mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 0,
    } as never);

    await expect(eraseAccountData(user._id)).rejects.toThrow(/could not be deleted/);
  });

  it('finishes every account that was claimed and not erased, and no other', async () => {
    const stuck = await accountWithABot();
    const alsoStuck = await makeUser({ email: OTHER, displayName: 'Other' });
    const active = await makeUser({ email: 'active@example.com', displayName: 'Active' });
    await UserModel.updateMany(
      { _id: { $in: [stuck._id, alsoStuck._id] } },
      { $set: { status: 'closing' } },
    );
    const key = loadEncryptionKey(env.ENCRYPTION_KEY);

    const result = await finishClosingAccounts(key, new Date());

    expect(result.failed).toEqual([]);
    expect(result.finished.map(String).sort()).toEqual(
      [stuck._id, alsoStuck._id].map(String).sort(),
    );
    expect(await UserModel.countDocuments({ _id: { $in: [stuck._id, alsoStuck._id] } })).toBe(0);
    expect(await ConnectionModel.countDocuments({ userId: stuck._id })).toBe(0);
    expect(await ClosedAccountModel.countDocuments()).toBe(2);
    expect(await UserModel.findById(active._id)).not.toBeNull();
    // Nothing left to finish.
    expect(await finishClosingAccounts(key, new Date())).toEqual({ finished: [], failed: [] });
  });

  it('goes on with the next account when one cannot be finished, and says which', async () => {
    const first = await makeUser({ displayName: 'First' });
    const second = await makeUser({ email: OTHER, displayName: 'Second' });
    await UserModel.updateMany({}, { $set: { status: 'closing' } });
    // The first one fails whatever it is asked: its rows cannot be erased.
    vi.spyOn(ConnectionModel, 'deleteMany').mockImplementationOnce((() => {
      throw new Error('database hiccup');
    }) as never);

    const result = await finishClosingAccounts(loadEncryptionKey(env.ENCRYPTION_KEY), new Date());

    expect(result.failed).toHaveLength(1);
    expect(result.finished).toHaveLength(1);
    // Exactly one of the two is gone, the other still waits for the next run.
    expect(await UserModel.countDocuments({ _id: { $in: [first._id, second._id] } })).toBe(1);
    const again = await finishClosingAccounts(loadEncryptionKey(env.ENCRYPTION_KEY), new Date());
    expect(again.finished).toHaveLength(1);
    expect(await UserModel.countDocuments({ _id: { $in: [first._id, second._id] } })).toBe(0);
  });

  it('takes a bot that was written while the erasure ran - the sweep after the account goes', async () => {
    const user = await makeUser();
    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'closing' } });
    const strategy = await BotModel.create({
      key: 'btc-daily',
      name: 'BTC daily',
      symbol: 'BTCUSDT',
      timeframe: '1D',
      createdBy: new Types.ObjectId(),
      webhookSecretEncrypted: placeholder,
    });
    // A start that was in flight lands its bot just as the account is deleted.
    const original = UserModel.deleteOne.bind(UserModel);
    vi.spyOn(UserModel, 'deleteOne').mockImplementation(((...args: Parameters<typeof original>) =>
      (async () => {
        await ConnectionModel.create({
          userId: user._id,
          botId: strategy._id,
          account: connectionAccountFixture(),
        });
        return original(...args);
      })()) as never);

    await eraseAccountData(user._id);

    expect(await ConnectionModel.countDocuments({ userId: user._id })).toBe(0);
    expect(await UserModel.findById(user._id)).toBeNull();
  });
});

describe('a closing account', () => {
  it('cannot refresh, sign in, or reset a password', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'closing' } });

    expect(
      (await request(app).post('/api/auth/refresh').set('Cookie', cookie).send({})).status,
    ).toBe(403);
    const reset = await request(app)
      .post('/api/auth/password-reset/request')
      .send({ email: EMAIL });
    expect(reset.status).toBe(202);
    // The answer is the same for every address - and nothing is sent to an account that is closing.
    expect(mailer.sent).toHaveLength(0);
  });
});

describe('the fingerprint of an address', () => {
  const key = loadEncryptionKey(env.ENCRYPTION_KEY);

  it('is the same for the same address however it is written', () => {
    expect(emailFingerprint(key, 'Shalom@Example.com ')).toBe(emailFingerprint(key, EMAIL));
  });

  it('differs between addresses, and between keys', () => {
    expect(emailFingerprint(key, EMAIL)).not.toBe(emailFingerprint(key, OTHER));
    expect(emailFingerprint(key, EMAIL)).not.toBe(emailFingerprint(Buffer.alloc(32, 9), EMAIL));
  });

  it('does not contain the address, and is not a plain hash of it', async () => {
    const { createHash } = await import('node:crypto');
    const fingerprint = emailFingerprint(key, EMAIL);
    expect(fingerprint).toMatch(/^v1:[0-9a-f]{64}$/);
    expect(fingerprint).not.toBe(`v1:${createHash('sha256').update(EMAIL).digest('hex')}`);
  });
});

// Keeps `RefreshSessionModel` in the picture: a sign-in leaves a session, and deleting erases it.
describe('sessions', () => {
  it('are erased with the account', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBeGreaterThan(0);

    expect((await confirm(cookie, await askAndRead(cookie))).status).toBe(200);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(0);
  });
});
