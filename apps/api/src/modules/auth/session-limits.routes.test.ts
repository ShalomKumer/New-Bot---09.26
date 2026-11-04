import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';
import { RefreshSessionModel } from './session/refresh-session.model.js';
import {
  oldestLiveSignIn,
  REFRESH_ABSOLUTE_TTL_SECONDS,
  REFRESH_IDLE_TTL_SECONDS,
  refreshExpiryOf,
  signInIsWithinLimit,
} from './session/session-lifetime.js';
import { endSignInOf } from './session/sessions.js';

useMemoryMongo();

afterEach(() => {
  vi.restoreAllMocks();
});

const env = createTestEnv();
const logger = createTestLogger(env);
const app = createApp({ env, logger, isDatabaseConnected: () => true });

const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = 'correct horse battery staple';
const ALICE = 'alice@example.com';
const BOB = 'bob@example.com';

const register = (email: string) =>
  request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: email.split('@')[0], legal: ACCEPTED_LEGAL });
const login = (email: string, password = PASSWORD, cookie = '') =>
  request(app).post('/api/auth/login').set('Cookie', cookie).send({ email, password });
const refresh = (cookie: string) => request(app).post('/api/auth/refresh').set('Cookie', cookie);
const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);

/** The `Cookie` header a browser would send back after this response. */
const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};
const setCookieOf = (res: request.Response, name: string): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.find((c) => c.startsWith(`${name}=`)) ?? '';
};
const maxAgeOf = (setCookie: string): number => Number(/Max-Age=(\d+)/.exec(setCookie)?.[1]);

const verified = async (email: string): Promise<void> => {
  await UserModel.updateOne({ email }, { $set: { emailVerified: true } });
};

/** What a row would look like if the sign-in had begun `days` ago and was last used `usedDaysAgo` ago. */
const ageEverySignIn = (days: number, usedDaysAgo = 0) => {
  const signedInAt = new Date(Date.now() - days * DAY);
  const expiresAt = new Date(Date.now() - usedDaysAgo * DAY + REFRESH_IDLE_TTL_SECONDS * 1000);
  return RefreshSessionModel.updateMany({}, { $set: { signedInAt, expiresAt } }).then(() => ({
    signedInAt,
    expiresAt,
  }));
};
const liveRows = () => RefreshSessionModel.find({ revokedAt: { $exists: false } }).sort({ _id: 1 });

describe('the lifetime of a sign-in (session-lifetime.ts)', () => {
  const t0 = new Date('2026-10-01T12:00:00.000Z');

  it('is 7 days idle and 30 days at most', () => {
    expect(REFRESH_IDLE_TTL_SECONDS).toBe(7 * 24 * 60 * 60);
    expect(REFRESH_ABSOLUTE_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it('gives a new sign-in 7 days, and a renewal 7 days from now', () => {
    expect(refreshExpiryOf(t0, t0)).toEqual(new Date(t0.getTime() + 7 * DAY));
    const day10 = new Date(t0.getTime() + 10 * DAY);
    expect(refreshExpiryOf(t0, day10)).toEqual(new Date(day10.getTime() + 7 * DAY));
  });

  it('never goes past 30 days from the sign-in, however late the renewal', () => {
    const day29 = new Date(t0.getTime() + 29 * DAY);
    expect(refreshExpiryOf(t0, day29)).toEqual(new Date(t0.getTime() + 30 * DAY));
    // The very last moment: a renewal at day 30 gives a token that is already over.
    const day30 = new Date(t0.getTime() + 30 * DAY);
    expect(refreshExpiryOf(t0, day30)).toEqual(day30);
  });

  it('reads the 30th day as over, one millisecond before it as live, and no date at all as over', () => {
    const at30 = new Date(t0.getTime() + 30 * DAY);
    expect(signInIsWithinLimit(t0, new Date(at30.getTime() - 1))).toBe(true);
    expect(signInIsWithinLimit(t0, at30)).toBe(false);
    expect(signInIsWithinLimit(t0, new Date(at30.getTime() + 1))).toBe(false);
    expect(signInIsWithinLimit(undefined, t0)).toBe(false);
    expect(signInIsWithinLimit(null, t0)).toBe(false);
    expect(oldestLiveSignIn(at30)).toEqual(t0);
  });
});

describe('a sign-in ends after 7 days unused (iron rule S5)', () => {
  it('begins at the moment of the sign-in, good for 7 days, and the cookie ends with it', async () => {
    const res = await register(ALICE);
    const row = (await RefreshSessionModel.findOne())!;

    expect(Math.abs(row.signedInAt.getTime() - Date.now())).toBeLessThan(10_000);
    expect(row.expiresAt.getTime() - row.signedInAt.getTime()).toBe(7 * DAY);
    const maxAge = maxAgeOf(setCookieOf(res, 'rt'));
    expect(maxAge).toBeLessThanOrEqual(7 * 24 * 60 * 60);
    expect(maxAge).toBeGreaterThan(7 * 24 * 60 * 60 - 10);
  });

  it('still renews after 6 days of not being used, and the renewal has 7 days again', async () => {
    const res = await register(ALICE);
    // Last renewed 6 days ago: one day left.
    const { signedInAt } = await ageEverySignIn(6, 6);

    const renewed = await refresh(cookieHeader(res));
    expect(renewed.status).toBe(200);
    const row = (await liveRows())[0]!;
    expect(row.signedInAt).toEqual(signedInAt);
    expect(Math.abs(row.expiresAt.getTime() - (Date.now() + 7 * DAY))).toBeLessThan(10_000);
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', cookieHeader(renewed))).status,
    ).toBe(200);
  });

  it('refuses to renew after 7 days unused, and the access token with it', async () => {
    const res = await register(ALICE);
    await ageEverySignIn(8, 8);

    const renewed = await refresh(cookieHeader(res));
    expect(renewed.status).toBe(401);
    // The browser is told to drop what it holds.
    expect(setCookieOf(renewed, 'rt')).toMatch(/Expires=Thu, 01 Jan 1970/);
    // The sign-in is over for the access token too, with minutes still on it.
    expect((await me(cookieHeader(res))).status).toBe(401);
    // Nothing of the account was deleted: signing in again simply works.
    expect(await UserModel.countDocuments({ email: ALICE })).toBe(1);
    expect((await login(ALICE)).status).toBe(200);
  });

  it('refuses on the second the 7 days run out, and accepts a second before', async () => {
    const res = await register(ALICE);
    const just = (offset: number) =>
      RefreshSessionModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() + offset) } });

    await just(-1);
    expect((await refresh(cookieHeader(res))).status).toBe(401);

    const again = await register(BOB);
    await just(5_000);
    expect((await refresh(cookieHeader(again))).status).toBe(200);
  });
});

describe('a sign-in ends after 30 days at most, however often it is used (iron rule S5)', () => {
  it('renews at day 29 for the one day that is left, not for 7', async () => {
    const res = await register(ALICE);
    // Used yesterday, as it has been every day: the idle limit is nowhere near, the absolute one is.
    const { signedInAt } = await ageEverySignIn(29, 1);

    const renewed = await refresh(cookieHeader(res));
    expect(renewed.status).toBe(200);
    const row = (await liveRows())[0]!;
    expect(row.signedInAt).toEqual(signedInAt);
    expect(row.expiresAt).toEqual(new Date(signedInAt.getTime() + 30 * DAY));
    const maxAge = maxAgeOf(setCookieOf(renewed, 'rt'));
    expect(maxAge).toBeLessThanOrEqual(86_400);
    expect(maxAge).toBeGreaterThan(86_400 - 10);
  });

  it('refuses at day 30 although the row says it has days left', async () => {
    const res = await register(ALICE);
    // Hand-made: an `expiresAt` that would allow it, so only the absolute limit can say no.
    await RefreshSessionModel.updateMany(
      {},
      {
        $set: {
          signedInAt: new Date(Date.now() - 30 * DAY - 1_000),
          expiresAt: new Date(Date.now() + 3 * DAY),
        },
      },
    );

    expect((await refresh(cookieHeader(res))).status).toBe(401);
    expect((await me(cookieHeader(res))).status).toBe(401);
  });

  it('keeps the clock across any number of renewals', async () => {
    const res = await register(ALICE);
    const { signedInAt } = await ageEverySignIn(12, 0);

    let cookie = cookieHeader(res);
    for (let i = 0; i < 3; i += 1) {
      const renewed = await refresh(cookie);
      expect(renewed.status).toBe(200);
      cookie = cookieHeader(renewed);
    }

    const rows = await RefreshSessionModel.find({});
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row.signedInAt).toEqual(signedInAt);
  });

  it('refuses a sign-in from before the limit existed (no start date), and its access token', async () => {
    const res = await register(ALICE);
    await RefreshSessionModel.collection.updateMany({}, { $unset: { signedInAt: 1 } });

    expect((await refresh(cookieHeader(res))).status).toBe(401);
    expect((await me(cookieHeader(res))).status).toBe(401);
  });

  it('lists only the sign-ins within the limit, and takes no cookie past it as proof', async () => {
    const first = await register(ALICE);
    await verified(ALICE);
    // Two more sign-ins of the same account from browsers that never presented a cookie: nothing ends them.
    const second = await login(ALICE);
    const third = await login(ALICE);
    const [one, two, three] = await RefreshSessionModel.find().sort({ _id: 1 });
    expect(new Set([one!.familyId, two!.familyId, three!.familyId]).size).toBe(3);
    const cookie = cookieHeader(first);
    const list = (header: string) => request(app).get('/api/auth/sessions').set('Cookie', header);
    expect((await list(cookie)).body.devices).toHaveLength(3);

    // The second is past 30 days although its row says it has days left; the third predates the field.
    await RefreshSessionModel.updateMany(
      { familyId: two!.familyId },
      { $set: { signedInAt: new Date(Date.now() - 31 * DAY) } },
    );
    await RefreshSessionModel.collection.updateMany(
      { familyId: three!.familyId },
      { $unset: { signedInAt: 1 } },
    );

    const listed = await list(cookie);
    expect(listed.status).toBe(200);
    expect(listed.body.devices).toHaveLength(1);

    // The proof is the refresh cookie of THIS account that is live and within the limit: a live access cookie
    // with the refresh cookie of the over-limit sign-in is refused (the access cookie alone would have passed).
    const part = (header: string, name: string) =>
      header.split('; ').find((c) => c.startsWith(`${name}=`))!;
    const mixed = `${part(cookie, 'at')}; ${part(cookieHeader(second), 'rt')}`;
    expect((await list(mixed)).status).toBe(401);
    const mixedThird = `${part(cookie, 'at')}; ${part(cookieHeader(third), 'rt')}`;
    expect((await list(mixedThird)).status).toBe(401);
  });

  it('does not count a sign-in that was already over as ended (so it is not recorded as an event)', async () => {
    const res = await register(ALICE);
    const token = /rt=([^;]+)/.exec(cookieHeader(res))![1]!;

    await RefreshSessionModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1_000) } });
    expect(await endSignInOf(token)).toBeNull();

    await RefreshSessionModel.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() + 60_000) } },
    );
    expect(await endSignInOf(token)).toEqual({ userId: expect.anything() });
    expect(await endSignInOf(token)).toBeNull();
    expect(await endSignInOf(undefined)).toBeNull();
    expect(await endSignInOf('not-a-token-we-ever-issued')).toBeNull();
  });

  it('is cleaned up by the database 30 days after the sign-in began, not when a token expires', () => {
    const indexes = RefreshSessionModel.schema.indexes();
    const cleanup = indexes.filter(([, options]) => options.expireAfterSeconds !== undefined);

    expect(cleanup).toEqual([
      [{ signedInAt: 1 }, expect.objectContaining({ expireAfterSeconds: 30 * 86_400 })],
    ]);
  });

  it('still catches a replayed token after the idle time of that token passed', async () => {
    const res = await register(ALICE);
    const renewed = await refresh(cookieHeader(res));
    expect(renewed.status).toBe(200);
    // The first token was renewed away 8 days ago in effect: its own 7 days are over, its sign-in is not.
    await RefreshSessionModel.updateMany(
      { replacedByHash: { $exists: true } },
      { $set: { expiresAt: new Date(Date.now() - DAY) } },
    );

    const replay = await refresh(cookieHeader(res));
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    expect(await liveRows()).toHaveLength(0);
  });
});

describe('what starts a new 30 days, and what does not', () => {
  it('does not start them on "sign out the other devices": the new session keeps the clock', async () => {
    const res = await register(ALICE);
    await verified(ALICE);
    const { signedInAt } = await ageEverySignIn(20, 0);

    const others = await request(app)
      .post('/api/auth/sign-out-others')
      .set('Cookie', cookieHeader(res))
      .send({});
    expect(others.status).toBe(200);

    const live = await liveRows();
    expect(live).toHaveLength(1);
    expect(live[0]!.signedInAt).toEqual(signedInAt);
    // 10 days are left of the 30, so 7 of them are the idle limit.
    expect(live[0]!.expiresAt.getTime() - Date.now()).toBeGreaterThan(7 * DAY - 10_000);
    expect(live[0]!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(7 * DAY);
  });

  it('cannot be used to stay signed in for ever: at day 29 the new session has one day', async () => {
    const res = await register(ALICE);
    await verified(ALICE);
    const { signedInAt } = await ageEverySignIn(29, 0);

    const others = await request(app)
      .post('/api/auth/sign-out-others')
      .set('Cookie', cookieHeader(res))
      .send({});
    expect(others.status).toBe(200);

    const live = await liveRows();
    expect(live[0]!.signedInAt).toEqual(signedInAt);
    expect(live[0]!.expiresAt).toEqual(new Date(signedInAt.getTime() + 30 * DAY));
  });

  it('does start them on a proof: a new password, and a new sign-in', async () => {
    const res = await register(ALICE);
    await verified(ALICE);
    await ageEverySignIn(20, 0);

    const changed = await request(app)
      .post('/api/account/password')
      .set('Cookie', cookieHeader(res))
      .send({ currentPassword: PASSWORD, newPassword: 'another horse battery staple' });
    expect(changed.status).toBe(200);
    const afterChange = await liveRows();
    expect(afterChange).toHaveLength(1);
    expect(Math.abs(afterChange[0]!.signedInAt.getTime() - Date.now())).toBeLessThan(10_000);

    await ageEverySignIn(20, 0);
    const again = await login(ALICE, 'another horse battery staple');
    expect(again.status).toBe(200);
    const fresh = (await liveRows()).find((row) => row.signedInAt.getTime() > Date.now() - 10_000);
    expect(fresh).toBeDefined();
  });
});

describe('a new sign-in ends the one the browser held (iron rules S5, S9)', () => {
  it('ends the same account’s earlier sign-in in that browser, whole, and its access token', async () => {
    const first = await register(ALICE);
    const old = cookieHeader(first);
    // The browser renewed once, so the family has two rows: both must end.
    const renewed = await refresh(old);
    const heldNow = cookieHeader(renewed);

    const second = await login(ALICE, PASSWORD, heldNow);

    expect(second.status).toBe(200);
    expect(await liveRows()).toHaveLength(1);
    expect((await me(heldNow)).status).toBe(401);
    expect((await me(cookieHeader(second))).status).toBe(200);
    await waitForAuditEntry({
      action: 'auth.session_replaced',
      actorUserId: (await UserModel.findOne({ email: ALICE }))!._id,
    });
  });

  it('ends another account’s sign-in too: nobody keeps a device they no longer hold', async () => {
    const alice = await register(ALICE);
    await register(BOB);
    const aliceCookie = cookieHeader(alice);
    const aliceId = (await UserModel.findOne({ email: ALICE }))!._id;

    const bobHere = await login(BOB, PASSWORD, aliceCookie);

    expect(bobHere.status).toBe(200);
    const aliceRows = await RefreshSessionModel.find({ userId: aliceId });
    expect(aliceRows).toHaveLength(1);
    expect(aliceRows[0]!.revokedAt).toBeInstanceOf(Date);
    // A copy of Alice’s cookies, kept from before, is dead on the next request.
    expect((await me(aliceCookie)).status).toBe(401);
    expect((await refresh(aliceCookie)).status).toBe(401);
    // The entry names Alice - whose device it was - and nothing of Bob.
    const entry = await waitForAuditEntry({
      action: 'auth.session_replaced',
      actorUserId: aliceId,
    });
    expect(JSON.stringify(entry)).not.toContain(BOB);
  });

  it('ends nothing when the sign-in fails', async () => {
    const since = new Date();
    const alice = await register(ALICE);
    const aliceCookie = cookieHeader(alice);

    const wrong = await login(ALICE, 'not the password', aliceCookie);
    const unknown = await login('nobody@example.com', PASSWORD, aliceCookie);

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await liveRows()).toHaveLength(1);
    expect((await me(aliceCookie)).status).toBe(200);
    // Both refusals are on the record before the absence of a "replaced" entry means anything.
    await waitForAuditCount(
      { action: 'auth.login', outcome: 'failure', createdAt: { $gte: since } },
      2,
    );
    expect(
      await AuditLogModel.countDocuments({
        action: 'auth.session_replaced',
        createdAt: { $gte: since },
      }),
    ).toBe(0);
  });

  it('ends the whole sign-in even when the browser presents a token that was already renewed away', async () => {
    const first = await register(ALICE);
    const renewed = await refresh(cookieHeader(first));
    expect(renewed.status).toBe(200);

    // Another tab renewed a moment ago; this one still sends the token from before.
    const second = await login(ALICE, PASSWORD, cookieHeader(first));

    expect(second.status).toBe(200);
    expect(await liveRows()).toHaveLength(1);
    expect((await me(cookieHeader(renewed))).status).toBe(401);
    expect((await me(cookieHeader(second))).status).toBe(200);
  });

  it('signs in all the same when ending the earlier sign-in fails, and says so in the log', async () => {
    const alice = await register(ALICE);
    const logged = vi.spyOn(logger, 'error');
    // The first read of a refresh row in a sign-in is the one that finds the earlier sign-in.
    vi.spyOn(RefreshSessionModel, 'findOne').mockRejectedValueOnce(new Error('database went away'));

    const res = await login(ALICE, PASSWORD, cookieHeader(alice));

    expect(res.status).toBe(200);
    expect(setCookieOf(res, 'rt')).toMatch(/^rt=[^;]+/);
    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      'Could not end the sign-in the browser held before this one',
    );
    // The earlier one is still there, and ends on its own limits.
    expect(await liveRows()).toHaveLength(2);
  });

  it('ends nothing for a cookie that names no sign-in, and signs in all the same', async () => {
    const since = new Date();
    const res = await login(ALICE, PASSWORD, 'rt=not-a-token-we-ever-issued').catch(() => null);
    // No such account yet: still a refusal, and nothing recorded as ended.
    expect(res?.status).toBe(401);

    await register(ALICE);
    const again = await login(ALICE, PASSWORD, 'rt=not-a-token-we-ever-issued');
    expect(again.status).toBe(200);
    expect(
      await AuditLogModel.countDocuments({
        action: 'auth.session_replaced',
        createdAt: { $gte: since },
      }),
    ).toBe(0);
  });

  it('ends the sign-in a browser held when it registers a new account', async () => {
    const alice = await register(ALICE);
    const aliceCookie = cookieHeader(alice);

    const bob = await request(app)
      .post('/api/auth/register')
      .set('Cookie', aliceCookie)
      .send({ email: BOB, password: PASSWORD, displayName: 'Bob', legal: ACCEPTED_LEGAL });

    expect(bob.status).toBe(201);
    expect((await me(aliceCookie)).status).toBe(401);
    expect((await me(cookieHeader(bob))).status).toBe(200);
    expect(await liveRows()).toHaveLength(1);
  });

  it('leaves a sign-out as one event: signing out is not "replaced"', async () => {
    const since = new Date();
    const alice = await register(ALICE);
    const out = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(alice));
    expect(out.status).toBe(204);

    await waitForAuditEntry({ action: 'auth.logout' });
    expect(
      await AuditLogModel.countDocuments({
        action: 'auth.session_replaced',
        createdAt: { $gte: since },
      }),
    ).toBe(0);
  });
});

describe('every route that sets the cookies of a sign-in has decided what happens to the one the browser held', () => {
  // A tripwire, like the one for cookies (`cookies.test.ts`): a new place that calls `setAuthCookies` changes the
  // count of its file and fails here until somebody decides. A route that starts a NEW sign-in calls
  // `endPresentedSignIn` before it; a renewal keeps its own family; a re-issue after a change of the account
  // (password, two-factor, address, "sign out others") follows `revokeAllSessions`, which ends the browser's own
  // family with all the others.
  const DECIDED: Record<string, { sets: number; ends: number }> = {
    'modules/auth/auth.routes.ts': { sets: 4, ends: 3 }, // register, claim-address, login / the renewal
    'modules/auth/google/google.routes.ts': { sets: 1, ends: 1 },
    'modules/auth/two-factor/two-factor.routes.ts': { sets: 1, ends: 1 },
    'modules/account/account.routes.ts': { sets: 6, ends: 0 }, // all after `revokeAllSessions`
  };

  it('is a list that matches the source', () => {
    const sourceRoot = join(__dirname, '../..');
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(join(dir, entry.name))
          : entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')
            ? [join(dir, entry.name)]
            : [],
      );

    const found: Record<string, { sets: number; ends: number }> = {};
    for (const file of walk(sourceRoot)) {
      const text = readFileSync(file, 'utf-8');
      const sets = [...text.matchAll(/\bsetAuthCookies\(/g)].length;
      const ends = [...text.matchAll(/\.endPresentedSignIn\(/g)].length;
      if (sets > 0 || ends > 0) {
        found[file.slice(sourceRoot.length + 1).replaceAll('\\', '/')] = { sets, ends };
      }
    }

    expect(
      found,
      'a place that sets the cookies of a sign-in changed: a NEW sign-in must call endPresentedSignIn first ' +
        '(docs/account.md, "How long a sign-in lasts"); then update this list',
    ).toEqual(DECIDED);
  });
});
