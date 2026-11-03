import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { loadEncryptionKey } from '../../../platform/crypto/secret-box.js';
import { createMemoryMailer, type OutgoingEmail } from '../../../platform/mail/mailer.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  interceptUserLookups,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { finishClosingAccounts } from '../../account/delete-account/account-erasure.js';
import { ClosedAccountModel } from '../../account/delete-account/closed-account.model.js';
import { EmailChangeUndoTokenModel } from '../../account/email-change/email-change-undo-token.model.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { ConnectionModel } from '../../connections/connection.model.js';
import { ConsentModel } from '../../legal/consent.model.js';
import { UserModel } from '../../users/user.model.js';
import { EmailVerificationTokenModel } from '../email-verification/email-verification-token.model.js';
import { hashPassword } from '../password/password.js';
import { PasswordResetTokenModel } from '../password-reset/password-reset-token.model.js';
import { RefreshSessionModel } from '../session/refresh-session.model.js';
import { ADDRESS_CLAIM_COOLDOWN_SECONDS } from './address-claim.service.js';
import { AddressClaimModel } from './address-claim.model.js';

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

const EMAIL = 'owner@example.com';
const OLD_VERSION = '2020-01-01';
const STRANGER_PASSWORD = 'the strangers own password 1';
const OWNER_PASSWORD = 'correct horse battery staple';
const TOKEN_PATTERN = /claim-address#token=([A-Za-z0-9_-]{43})/;

const register = (body: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/auth/register')
    .send({
      email: EMAIL,
      password: STRANGER_PASSWORD,
      displayName: 'Stranger',
      legal: ACCEPTED_LEGAL,
      ...body,
    });

const claim = (body: Record<string, unknown>) =>
  request(app).post('/api/auth/claim-address').send(body);

const claimBody = (token: string, overrides: Record<string, unknown> = {}) => ({
  token,
  password: OWNER_PASSWORD,
  displayName: 'The Owner',
  legal: ACCEPTED_LEGAL,
  ...overrides,
});

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const tokenIn = (email: OutgoingEmail): string => {
  const match = TOKEN_PATTERN.exec(email.text);
  expect(match).not.toBeNull();
  return match![1]!;
};

const claimMails = (to = EMAIL): OutgoingEmail[] =>
  mailer.sent.filter((email) => email.to === to && TOKEN_PATTERN.test(email.text));

/** A stranger (or a typo) registers the address; nothing is verified. Returns the holder's id. */
const holderRegisters = async (): Promise<string> => {
  const res = await register();
  expect(res.status).toBe(201);
  mailer.clear();
  return (res.body as { user: { id: string } }).user.id;
};

/** Asks for the link the way the owner does - by registering - and returns what came in the mail. */
const ownerAsks = async (email = EMAIL): Promise<string> => {
  const res = await register({ email, password: OWNER_PASSWORD, displayName: 'The Owner' });
  expect(res.status).toBe(202);
  const mails = claimMails(email);
  expect(mails).toHaveLength(1);
  return tokenIn(mails[0]!);
};

/** Lets the cooldown go by without waiting for it. */
const skipCooldown = () =>
  AddressClaimModel.updateOne(
    { email: EMAIL },
    { $set: { sentAt: new Date(Date.now() - (ADDRESS_CLAIM_COOLDOWN_SECONDS + 1) * 1000) } },
  );

describe('registering with an address that an unverified account holds', () => {
  it('makes no account, signs nobody in, and mails the address a link', async () => {
    const holderId = await holderRegisters();

    const res = await register({ password: OWNER_PASSWORD, displayName: 'The Owner' });

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ claimSent: true });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
    const holder = await UserModel.findOne({ email: EMAIL });
    expect(holder?._id.toString()).toBe(holderId);
    expect(holder?.emailVerified).toBe(false);
    expect(holder?.displayName).toBe('Stranger');

    const mails = claimMails();
    expect(mails).toHaveLength(1);
    // The mail names nobody: not the stranger who holds the address, not the one who asked.
    expect(mails[0]!.text).not.toContain('Stranger');
    expect(mails[0]!.text).not.toContain('The Owner');
    expect(mails[0]!.to).toBe(EMAIL);
    // The token rides in the fragment, which no server - ours, a CDN, a proxy - ever sees.
    expect(mails[0]!.text).toContain('/claim-address#token=');
    expect(mails[0]!.text).not.toContain('?token=');
  });

  it('keeps only the hash of the link', async () => {
    await holderRegisters();
    const token = await ownerAsks();
    const row = await AddressClaimModel.findOne({ email: EMAIL }).lean();
    expect(row).not.toBeNull();
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('stores neither the name nor the password that were typed with the request', async () => {
    await holderRegisters();
    await ownerAsks();
    const row = await AddressClaimModel.collection.findOne({ email: EMAIL });
    expect(Object.keys(row ?? {}).sort()).toEqual(
      ['__v', '_id', 'createdAt', 'email', 'expiresAt', 'sentAt', 'tokenHash', 'updatedAt'].sort(),
    );
  });

  it('answers a second request within the minute the same way and mails nothing more', async () => {
    await holderRegisters();
    await ownerAsks();

    const again = await register({ password: OWNER_PASSWORD });

    expect(again.status).toBe(202);
    expect(again.body).toEqual({ claimSent: true });
    expect(claimMails()).toHaveLength(1);
  });

  it('lets two requests at the same moment send one mail', async () => {
    await holderRegisters();

    const results = await Promise.all([register(), register(), register()]);

    expect(results.map((res) => res.status)).toEqual([202, 202, 202]);
    expect(claimMails()).toHaveLength(1);
  });

  it('sends a new link after the minute, and the older one dies', async () => {
    await holderRegisters();
    const first = await ownerAsks();
    await skipCooldown();
    mailer.clear();

    const second = await ownerAsks();

    expect(second).not.toBe(first);
    expect((await claim(claimBody(first))).status).toBe(400);
    expect((await claim(claimBody(second))).status).toBe(201);
  });

  it('says so when the mail cannot be sent, and lets the person ask again at once', async () => {
    await holderRegisters();
    mailer.failWith(new Error('smtp down'));

    const failed = await register();

    expect(failed.status).toBe(503);
    expect(failed.body.error.code).toBe('EMAIL_NOT_SENT');
    expect(await AddressClaimModel.countDocuments()).toBe(0);

    mailer.failWith(null);
    const retry = await register();
    expect(retry.status).toBe(202);
    expect(claimMails()).toHaveLength(1);
  });

  it('is still EMAIL_TAKEN for a verified account, with no mail', async () => {
    await holderRegisters();
    await UserModel.updateOne({ email: EMAIL }, { $set: { emailVerified: true } });

    const res = await register();

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(mailer.sent).toHaveLength(0);
    expect(await AddressClaimModel.countDocuments()).toBe(0);
  });

  it.each([
    ['an admin', { role: 'admin' }],
    ['a suspended account', { status: 'suspended' }],
    ['an account being deleted', { status: 'closing' }],
    ['a Google account', { googleId: 'google-sub-1' }],
  ] as const)(
    'is still EMAIL_TAKEN for %s that is not verified, with no mail',
    async (_name, extra) => {
      await UserModel.create({
        email: EMAIL,
        displayName: 'Holder',
        passwordHash: await hashPassword(STRANGER_PASSWORD),
        emailVerified: false,
        ...extra,
      });

      const res = await register();

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_TAKEN');
      expect(mailer.sent).toHaveLength(0);
    },
  );

  it('answers a page that shows old texts before it looks at the address', async () => {
    await holderRegisters();
    const res = await register({ legal: { terms: OLD_VERSION, privacy: OLD_VERSION } });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LEGAL_VERSION_OUTDATED');
    expect(mailer.sent).toHaveLength(0);
  });

  it('is audited without the address', async () => {
    await holderRegisters();
    // The log is written after the answer, and a late entry of an earlier test looks like this one's: only what
    // came after this point counts.
    const since = new Date();
    await ownerAsks();
    const entry = await waitForAuditEntry({
      action: 'auth.address_claim_request',
      createdAt: { $gt: since },
    });
    expect(JSON.stringify(entry.toObject())).not.toContain(EMAIL);
  });
});

describe('POST /api/auth/claim-address', () => {
  it('erases the unverified account, makes a verified one with the chosen name and password, and signs it in', async () => {
    const holderId = await holderRegisters();
    const holderSession = await RefreshSessionModel.countDocuments({ userId: holderId });
    expect(holderSession).toBeGreaterThan(0);
    expect(await EmailVerificationTokenModel.countDocuments({ userId: holderId })).toBe(1);
    const token = await ownerAsks();

    const res = await claim(claimBody(token));

    expect(res.status).toBe(201);
    const { user } = res.body as {
      user: { id: string; email: string; displayName: string; emailVerified: boolean };
    };
    expect(user).toMatchObject({ email: EMAIL, displayName: 'The Owner', emailVerified: true });
    expect(user.id).not.toBe(holderId);
    expect(res.headers['set-cookie']).toBeDefined();

    // The holder is gone, with what the map says goes with it.
    expect(await UserModel.findById(holderId)).toBeNull();
    expect(await RefreshSessionModel.countDocuments({ userId: holderId })).toBe(0);
    expect(await EmailVerificationTokenModel.countDocuments({ userId: holderId })).toBe(0);
    // ... and what the map says stays, stays: the consents and the log.
    expect(await ConsentModel.countDocuments({ userId: holderId })).toBe(2);
    expect(await AuditLogModel.countDocuments({ actorUserId: holderId })).toBeGreaterThan(0);
    // The address was never the holder's: no fingerprint connects it to their evidence.
    expect(await ClosedAccountModel.countDocuments()).toBe(0);
    // The new account has its own evidence, written for it.
    expect(await ConsentModel.countDocuments({ userId: user.id, via: 'register' })).toBe(2);

    // The session works, and it is the new account's.
    const me = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(res));
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ id: user.id, emailVerified: true });
  });

  it('leaves a log entry under the erased account that says why it is gone', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    await claim(claimBody(token));
    const entry = await waitForAuditEntry({
      action: 'account.address_released',
      actorUserId: new Types.ObjectId(holderId),
    });
    expect(entry.outcome).toBe('success');
  });

  it('signs in with the chosen password, never the stranger’s', async () => {
    await holderRegisters();
    const token = await ownerAsks();
    await claim(claimBody(token));

    const stranger = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: STRANGER_PASSWORD });
    const owner = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: OWNER_PASSWORD });

    expect(stranger.status).toBe(401);
    expect(owner.status).toBe(200);
  });

  it('ends the stranger’s session at once', async () => {
    const holderRes = await register();
    const strangerCookie = cookieHeader(holderRes);
    expect((await request(app).get('/api/auth/me').set('Cookie', strangerCookie)).status).toBe(200);
    mailer.clear();
    const token = await ownerAsks();

    await claim(claimBody(token));

    expect((await request(app).get('/api/auth/me').set('Cookie', strangerCookie)).status).toBe(401);
  });

  it('ends the sign-in the browser of the owner held before, whoever’s it was (iron rule S5)', async () => {
    const since = new Date();
    await holderRegisters();
    // The owner’s browser still holds somebody else’s session when the link is opened.
    const other = await register({
      email: 'bystander@example.com',
      password: OWNER_PASSWORD,
      displayName: 'Bystander',
    });
    const otherCookie = cookieHeader(other);
    expect((await request(app).get('/api/auth/me').set('Cookie', otherCookie)).status).toBe(200);
    const token = await ownerAsks();

    const claimed = await request(app)
      .post('/api/auth/claim-address')
      .set('Cookie', otherCookie)
      .send(claimBody(token));

    expect(claimed.status).toBe(201);
    expect((await request(app).get('/api/auth/me').set('Cookie', otherCookie)).status).toBe(401);
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', cookieHeader(claimed))).status,
    ).toBe(200);
    await waitForAuditCount({ action: 'auth.session_replaced', createdAt: { $gte: since } }, 1);
  });

  it('works once', async () => {
    await holderRegisters();
    const token = await ownerAsks();
    expect((await claim(claimBody(token))).status).toBe(201);

    const again = await claim(claimBody(token, { displayName: 'Someone else' }));

    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_ADDRESS_CLAIM_TOKEN');
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
    expect((await UserModel.findOne({ email: EMAIL }))?.displayName).toBe('The Owner');
  });

  it('gives the address to one of two redemptions at the same moment', async () => {
    await holderRegisters();
    const token = await ownerAsks();

    const results = await Promise.all([
      claim(claimBody(token, { displayName: 'First' })),
      claim(claimBody(token, { displayName: 'Second' })),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([201, 400]);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
  });

  it.each([
    ['one that was never sent', 'A'.repeat(43)],
    ['one with a changed character', 'x'.repeat(43)],
  ])('refuses %s', async (_name, token) => {
    await holderRegisters();
    await ownerAsks();
    const res = await claim(claimBody(token));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ADDRESS_CLAIM_TOKEN');
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
    expect((await UserModel.findOne({ email: EMAIL }))?.displayName).toBe('Stranger');
  });

  it.each([
    ['too short', 'abc'],
    ['not base64url', `${'a'.repeat(42)}!`],
    ['empty', ''],
  ])('refuses a token that is %s before looking anything up', async (_name, token) => {
    const res = await claim(claimBody(token));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('refuses extra fields in the body', async () => {
    await holderRegisters();
    const token = await ownerAsks();
    const res = await claim({ ...claimBody(token), role: 'admin' });
    expect(res.status).toBe(400);
  });

  it('refuses an expired link', async () => {
    await holderRegisters();
    const token = await ownerAsks();
    await AddressClaimModel.updateOne(
      { email: EMAIL },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    const res = await claim(claimBody(token));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ADDRESS_CLAIM_TOKEN');
    expect((await UserModel.findOne({ email: EMAIL }))?.displayName).toBe('Stranger');
  });

  it('refuses when the holder verified the address in the meantime, and leaves it alone', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    await UserModel.updateOne({ email: EMAIL }, { $set: { emailVerified: true } });

    const res = await claim(claimBody(token));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ADDRESS_CLAIM_TOKEN');
    const holder = await UserModel.findById(holderId);
    expect(holder).not.toBeNull();
    expect(holder?.status).toBe('active');
    expect(await RefreshSessionModel.countDocuments({ userId: holderId })).toBeGreaterThan(0);
  });

  it.each([
    ['an admin', { role: 'admin' }],
    ['a suspended account', { status: 'suspended' }],
    ['a Google account', { googleId: 'google-sub-2' }],
  ])('refuses when the holder became %s, and leaves it alone', async (_name, extra) => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    await UserModel.updateOne({ email: EMAIL }, { $set: extra });

    const res = await claim(claimBody(token));

    expect(res.status).toBe(400);
    expect(await UserModel.findById(holderId)).not.toBeNull();
  });

  it('refuses while the address is held for the undo of an address change', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    await EmailChangeUndoTokenModel.create({
      userId: new Types.ObjectId(),
      tokenHash: 'h'.repeat(64),
      restoreEmail: EMAIL,
      hadGoogle: false,
      expiresAt: new Date(Date.now() + 3600_000),
    });

    const res = await claim(claimBody(token));

    expect(res.status).toBe(400);
    expect(await UserModel.findById(holderId)).not.toBeNull();
  });

  it.each([
    ['verified', { $set: { emailVerified: true } }],
    ['linked to Google', { $set: { googleId: 'google-sub-race' } }],
    ['made an admin', { $set: { role: 'admin' } }],
    ['suspended', { $set: { status: 'suspended' } }],
    ['signed out of everything', { $inc: { sessionVersion: 1 } }],
    ['moved to another address', { $set: { email: 'moved@example.com' } }],
  ] as const)(
    'erases nothing when the holder is %s between the moment it is read and the moment it is claimed',
    async (_name, change) => {
      const holderId = await holderRegisters();
      const token = await ownerAsks();
      interceptUserLookups((field, perform) =>
        field === 'email'
          ? (async () => {
              const found = await perform();
              await UserModel.updateOne({ _id: holderId }, change as never);
              return found;
            })()
          : undefined,
      );

      const res = await claim(claimBody(token));

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_ADDRESS_CLAIM_TOKEN');
      const holder = await UserModel.findById(holderId);
      expect(holder).not.toBeNull();
      expect(holder?.status === 'closing').toBe(false);
      expect(await RefreshSessionModel.countDocuments({ userId: holderId })).toBeGreaterThan(0);
    },
  );

  it('refuses an address that nobody holds but an undo link does', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    await UserModel.deleteOne({ _id: holderId });
    await EmailChangeUndoTokenModel.create({
      userId: new Types.ObjectId(),
      tokenHash: 'u'.repeat(64),
      restoreEmail: EMAIL,
      hadGoogle: false,
      expiresAt: new Date(Date.now() + 3600_000),
    });

    const res = await claim(claimBody(token));

    expect(res.status).toBe(400);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(0);
  });

  it('never erases an account that owns a bot, whatever its state says', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    vi.spyOn(ConnectionModel, 'exists').mockResolvedValue({ _id: new Types.ObjectId() } as never);

    const res = await claim(claimBody(token));

    expect(res.status).toBe(400);
    expect((await UserModel.findById(holderId))?.status).toBe('active');
  });

  it('does not redeem a link that a newer request replaced after it was looked up', async () => {
    await holderRegisters();
    const token = await ownerAsks();
    const original = AddressClaimModel.findOne.bind(AddressClaimModel) as unknown as (
      ...args: unknown[]
    ) => PromiseLike<{ _id: Types.ObjectId } | null>;
    vi.spyOn(AddressClaimModel, 'findOne').mockImplementationOnce(((...args: unknown[]) =>
      (async () => {
        const found = await original(...args);
        // A newer request lands now: its link is the only one that may work.
        await AddressClaimModel.updateOne(
          { _id: found!._id },
          { $set: { tokenHash: 'n'.repeat(64) } },
        );
        return found;
      })()) as never);

    const res = await claim(claimBody(token));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ADDRESS_CLAIM_TOKEN');
    expect((await UserModel.findOne({ email: EMAIL }))?.displayName).toBe('Stranger');
  });

  it('works for a link asked for after a refused one (a spent row is made new again)', async () => {
    await holderRegisters();
    const first = await ownerAsks();
    // Somebody registers the address in the very moment between the release and the write: the link is spent.
    const original = UserModel.create.bind(UserModel) as (...args: unknown[]) => Promise<unknown>;
    vi.spyOn(UserModel, 'create').mockImplementationOnce((async (...args: unknown[]) => {
      await original({
        email: EMAIL,
        displayName: 'Quick',
        passwordHash: await hashPassword(STRANGER_PASSWORD),
      });
      return original(...args);
    }) as never);
    expect((await claim(claimBody(first))).status).toBe(409);
    mailer.clear();

    // The competitor never verified either, so the owner asks again - and this link must work.
    await skipCooldown();
    const second = await ownerAsks();
    const res = await claim(claimBody(second));

    expect(res.status).toBe(201);
    expect((await UserModel.findOne({ email: EMAIL }))?.displayName).toBe('The Owner');
  });

  it('makes the account at once when nobody holds the address any more', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    await UserModel.deleteOne({ _id: holderId });
    const since = new Date();

    const res = await claim(claimBody(token));

    expect(res.status).toBe(201);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
    // Nobody was erased by this one.
    const entry = await waitForAuditEntry({
      action: 'auth.address_claim',
      outcome: 'success',
      createdAt: { $gt: since },
    });
    expect(entry.metadata).toMatchObject({ released: false });
  });

  it('refuses a password that contains the address, and does not spend the link', async () => {
    await holderRegisters();
    const token = await ownerAsks();

    const refused = await claim(claimBody(token, { password: `x-${EMAIL}-yz` }));
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe('VALIDATION_ERROR');

    expect((await claim(claimBody(token))).status).toBe(201);
  });

  it('refuses old texts and does not spend the link', async () => {
    await holderRegisters();
    const token = await ownerAsks();

    const refused = await claim(
      claimBody(token, { legal: { terms: OLD_VERSION, privacy: OLD_VERSION } }),
    );
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('LEGAL_VERSION_OUTDATED');

    expect((await claim(claimBody(token))).status).toBe(201);
  });

  it('gives the link back when something fails before the person has an account', async () => {
    await holderRegisters();
    const token = await ownerAsks();
    vi.spyOn(UserModel, 'create').mockRejectedValueOnce(new Error('database went away'));

    const failed = await claim(claimBody(token));
    expect(failed.status).toBe(500);

    // The holder is already gone, so the same link finds the address free.
    const retry = await claim(claimBody(token));
    expect(retry.status).toBe(201);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
  });

  it('answers EMAIL_TAKEN when someone else took the address between the release and the write', async () => {
    await holderRegisters();
    const token = await ownerAsks();
    const original = UserModel.create.bind(UserModel) as (...args: unknown[]) => Promise<unknown>;
    vi.spyOn(UserModel, 'create').mockImplementationOnce((async (...args: unknown[]) => {
      await original({
        email: EMAIL,
        displayName: 'Quick',
        passwordHash: await hashPassword(OWNER_PASSWORD),
        emailVerified: true,
      });
      return original(...args);
    }) as never);

    const res = await claim(claimBody(token));

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
  });

  it('finishes a cut-off erasure itself when the same link is used again', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    vi.spyOn(UserModel, 'deleteOne').mockRejectedValueOnce(new Error('cut off'));

    const cut = await claim(claimBody(token));
    expect(cut.status).toBe(500);
    expect((await UserModel.findById(holderId))?.status).toBe('closing');

    // The link was handed back, and the person holds the proof of the inbox: the half-done release is finished.
    const retry = await claim(claimBody(token));

    expect(retry.status).toBe(201);
    expect(await UserModel.findById(holderId)).toBeNull();
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
    expect((await UserModel.findOne({ email: EMAIL }))?.displayName).toBe('The Owner');
    expect(await ClosedAccountModel.countDocuments()).toBe(0);
  });

  it('does not finish the erasure of a verified account that is being deleted by its owner', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    await UserModel.updateOne(
      { _id: holderId },
      { $set: { status: 'closing', emailVerified: true } },
    );

    const res = await claim(claimBody(token));

    expect(res.status).toBe(400);
    expect(await UserModel.findById(holderId)).not.toBeNull();
  });

  it('finishes a cut-off release by hand without writing a fingerprint, which a deletion would', async () => {
    const holderId = await holderRegisters();
    const token = await ownerAsks();
    vi.spyOn(UserModel, 'deleteOne').mockRejectedValueOnce(new Error('cut off'));
    expect((await claim(claimBody(token))).status).toBe(500);

    const { finished, failed } = await finishClosingAccounts(
      loadEncryptionKey(env.ENCRYPTION_KEY),
      new Date(),
    );

    expect(failed).toEqual([]);
    expect(finished.map(String)).toEqual([holderId]);
    expect(await UserModel.findById(holderId)).toBeNull();
    // The address was never the holder's: nothing connects it to the holder's consents and log.
    expect(await ClosedAccountModel.countDocuments()).toBe(0);
    // The owner simply registers: nobody holds the address now.
    const fresh = await register({ password: OWNER_PASSWORD, displayName: 'The Owner' });
    expect(fresh.status).toBe(201);
  });
});

describe('asking to reset the password of an unverified account', () => {
  const askReset = (email = EMAIL) =>
    request(app).post('/api/auth/password-reset/request').send({ email });
  const waitForMails = (count: number) =>
    vi.waitFor(() => {
      expect(mailer.sent).toHaveLength(count);
    });

  it('mails the inbox the address-claim link, never a reset link', async () => {
    const holderId = await holderRegisters();

    const res = await askReset();

    expect(res.status).toBe(202);
    await waitForMails(1);
    expect(claimMails()).toHaveLength(1);
    expect(mailer.sent[0]!.text).not.toContain('reset-password');
    expect(await PasswordResetTokenModel.countDocuments({ userId: holderId })).toBe(0);
    // The registrant's account is as it was: nothing of it was handed out.
    expect((await UserModel.findById(holderId))?.emailVerified).toBe(false);
  });

  it('lets the inbox’s owner take the address that way, with a password of their own', async () => {
    const holderId = await holderRegisters();
    await askReset();
    await waitForMails(1);
    const token = tokenIn(claimMails()[0]!);

    const res = await claim(claimBody(token));

    expect(res.status).toBe(201);
    expect(await UserModel.findById(holderId)).toBeNull();
    expect((await UserModel.findOne({ email: EMAIL }))?.displayName).toBe('The Owner');
  });

  it('sends one mail for a request and a registration at the same moment', async () => {
    await holderRegisters();
    const since = new Date();

    await Promise.all([askReset(), register()]);
    // The reset route answers first and works after: wait for ITS work to be over - the mail and its log entry - so
    // nothing of it can land in the next test.
    await waitForMails(1);
    await vi.waitFor(async () => {
      expect(
        await AuditLogModel.countDocuments({
          action: 'auth.password_reset_requested',
          createdAt: { $gt: since },
        }),
      ).toBe(1);
    });

    expect(claimMails()).toHaveLength(1);
    expect(await AddressClaimModel.countDocuments()).toBe(1);
  });

  it('is answered the same for an address nobody holds', async () => {
    const res = await askReset('nobody@example.com');
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ ok: true });
    expect(mailer.sent).toHaveLength(0);
  });

  it('still sends an ordinary reset link to a verified account', async () => {
    await holderRegisters();
    await UserModel.updateOne({ email: EMAIL }, { $set: { emailVerified: true } });

    await askReset();

    await waitForMails(1);
    expect(mailer.sent[0]!.text).toContain('reset-password');
    expect(claimMails()).toHaveLength(0);
  });

  it.each([
    ['an admin', { role: 'admin' }],
    ['a Google account', { googleId: 'google-sub-reset' }],
  ] as const)(
    'still sends an ordinary reset link to an unverified account that is %s',
    async (_name, extra) => {
      await UserModel.create({
        email: EMAIL,
        displayName: 'Holder',
        passwordHash: await hashPassword(STRANGER_PASSWORD),
        emailVerified: false,
        ...extra,
      });

      await askReset();

      await waitForMails(1);
      expect(mailer.sent[0]!.text).toContain('reset-password');
      expect(claimMails()).toHaveLength(0);
    },
  );

  it('sends nothing to an unverified account that is being erased', async () => {
    await holderRegisters();
    await UserModel.updateOne({ email: EMAIL }, { $set: { status: 'closing' } });
    const since = new Date();

    await askReset();
    await vi.waitFor(async () => {
      expect(
        await AuditLogModel.countDocuments({
          action: 'auth.password_reset_requested',
          'metadata.reason': 'suspended',
          createdAt: { $gt: since },
        }),
      ).toBe(1);
    });
    expect(mailer.sent).toHaveLength(0);
  });

  it('sends nothing to a suspended unverified account', async () => {
    await holderRegisters();
    await UserModel.updateOne({ email: EMAIL }, { $set: { status: 'suspended' } });
    const since = new Date();

    await askReset();
    // The route answers first and works after: give the work its time before looking for nothing.
    await vi.waitFor(async () => {
      expect(
        await AuditLogModel.countDocuments({
          action: 'auth.password_reset_requested',
          'metadata.reason': 'suspended',
          createdAt: { $gt: since },
        }),
      ).toBe(1);
    });
    expect(mailer.sent).toHaveLength(0);
  });
});
