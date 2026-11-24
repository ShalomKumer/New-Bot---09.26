import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORDER_VALIDITY_MS } from '../engine/engine.constants.js';
import { createApp } from '../../app.js';
import type { ExchangeKeyVerifier } from '../../exchanges/adapter.js';
import { seedProposal, seedSignal } from '../../test/engine-fixtures.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  RISK_ACCEPTED,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { finishApprovals } from '../engine/proposals/finish-approvals.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { BotModel } from '../bots/bot.model.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { UserModel } from '../users/user.model.js';
import { OrderModel, ProposalModel } from '../../platform/db/models.js';

useMemoryMongo();

const env = createTestEnv();
const PASSWORD = 'correct horse battery staple';

const adapter: ExchangeKeyVerifier = {
  id: 'binance',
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

let strategyCounter = 0;
let keyCounter = 0;

/** A published, active strategy (made by an admin, as the product makes them). */
const createStrategy = async () => {
  const admin = await registerUser(`admin-${String((strategyCounter += 1))}@example.com`);
  await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(admin.userId, env);
  const created = await request(app)
    .post('/api/admin/bots')
    .set('Cookie', admin.cookie)
    .send({
      key: `proposal-bot-${String(strategyCounter)}`,
      name: 'Proposal bot',
      symbol: 'BTCUSDT',
      timeframe: '1D',
    });
  expect(created.status).toBe(201);
  const activated = await request(app)
    .patch(`/api/admin/bots/${created.body.bot.id as string}/status`)
    .set('Cookie', admin.cookie)
    .send({ status: 'active' });
  expect(activated.status).toBe(200);
  return created.body.bot as { id: string };
};

/** A person with a MANUAL bot on a strategy, started through the API. */
const manualBot = async (email: string, strategyId: string) => {
  const { cookie, userId } = await registerUser(email);
  keyCounter += 1;
  const started = await request(app)
    .post('/api/connections')
    .set('Cookie', cookie)
    .send({
      botId: strategyId,
      exchange: 'binance',
      label: 'BTC sub-account',
      subAccountRef: `sub-${String(keyCounter)}`,
      apiKey: `a-valid-looking-key-${String(keyCounter)}`,
      apiSecret: 'a-valid-looking-secret',
      riskAccepted: RISK_ACCEPTED,
      mode: 'manual',
    });
  expect(started.status).toBe(201);
  const connection = (await ConnectionModel.findById(started.body.connection.id as string))!;
  return { cookie, userId, connection };
};

/** A proposal waiting for the bot, for a signal that came `minutesAgo` minutes ago. */
const waitingProposal = async (
  scene: Awaited<ReturnType<typeof manualBot>>,
  strategyId: string,
  { minutesAgo = 1, side = 'buy' as 'buy' | 'sell' } = {},
) => {
  const signal = await seedSignal(new Types.ObjectId(strategyId), {
    action: side,
    receivedAt: new Date(Date.now() - minutesAgo * 60_000),
    status: 'completed',
  });
  return seedProposal(scene.connection, signal);
};

const approve = (cookie: string, id: string, body: Record<string, unknown> = {}) =>
  request(app).post(`/api/proposals/${id}/approve`).set('Cookie', cookie).send(body);
const skip = (cookie: string, id: string, body: Record<string, unknown> = {}) =>
  request(app).post(`/api/proposals/${id}/skip`).set('Cookie', cookie).send(body);

const stateOf = async (id: unknown) => (await ProposalModel.findById(id).lean())?.state;

const VIEW_KEYS = [
  'connectionId',
  'decidedAt',
  'exchange',
  'expiresAt',
  'id',
  'phase',
  'price',
  'side',
  'signalReceivedAt',
  'state',
  'symbol',
  'warnAt',
];

describe('GET /api/proposals', () => {
  it('needs a session', async () => {
    expect((await request(app).get('/api/proposals')).status).toBe(401);
  });

  it('lists the waiting proposals of the person, in an allowlist, and nobody else’s', async () => {
    const strategy = await createStrategy();
    const mine = await manualBot('mine@example.com', strategy.id);
    const theirs = await manualBot('theirs@example.com', strategy.id);
    const wanted = await waitingProposal(mine, strategy.id);
    await waitingProposal(theirs, strategy.id);

    const res = await request(app).get('/api/proposals').set('Cookie', mine.cookie);

    expect(res.status).toBe(200);
    expect(res.body.proposals).toHaveLength(1);
    expect(res.body.proposals[0]).toMatchObject({
      id: wanted._id.toString(),
      connectionId: mine.connection._id.toString(),
      side: 'buy',
      symbol: 'BTCUSDT',
      exchange: 'binance',
      price: '45000.5',
      state: 'waiting',
      phase: 'fresh',
      decidedAt: null,
    });
    expect(Object.keys(res.body.proposals[0]).sort()).toEqual(VIEW_KEYS);
    expect(JSON.stringify(res.body)).not.toMatch(/uid-of-|accountExchangeUid|userId|signalId/);
  });

  it('says the price warning once the warning time has passed - by the server’s clock', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    await waitingProposal(scene, strategy.id, { minutesAgo: 40 });

    const res = await request(app).get('/api/proposals').set('Cookie', scene.cookie);

    expect(res.body.proposals[0].phase).toBe('price_may_have_changed');
  });

  it('lists only waiting proposals', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);
    await ProposalModel.updateOne({ _id: proposal._id }, { state: 'skipped' });

    const res = await request(app).get('/api/proposals').set('Cookie', scene.cookie);

    expect(res.body.proposals).toEqual([]);
  });

  it('can be narrowed to one bot, and refuses a filter it does not know', async () => {
    const strategy = await createStrategy();
    const other = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const second = await manualBot('second@example.com', other.id);
    // The second bot belongs to somebody else, so the first person's own list never holds it, filter or not.
    await waitingProposal(scene, strategy.id);
    await waitingProposal(second, other.id);

    const own = await request(app)
      .get(`/api/proposals?connectionId=${scene.connection._id.toString()}`)
      .set('Cookie', scene.cookie);
    const foreign = await request(app)
      .get(`/api/proposals?connectionId=${second.connection._id.toString()}`)
      .set('Cookie', scene.cookie);

    expect(own.body.proposals).toHaveLength(1);
    expect(foreign.body.proposals).toEqual([]);
    for (const bad of ['connectionId=nope', 'userId=x', 'connectionId[$ne]=x', 'state=approved']) {
      expect(
        (await request(app).get(`/api/proposals?${bad}`).set('Cookie', scene.cookie)).status,
        bad,
      ).toBe(400);
    }
  });
});

describe('POST /api/proposals/:id/approve', () => {
  it('needs a session', async () => {
    const res = await request(app)
      .post(`/api/proposals/${new Types.ObjectId().toString()}/approve`)
      .send({});
    expect(res.status).toBe(401);
  });

  it('approves in one decision and writes the order for the worker - and never calls the exchange', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id, { minutesAgo: 40 });

    const res = await approve(scene.cookie, proposal._id.toString());

    expect(res.status).toBe(200);
    expect(res.body.proposal).toMatchObject({
      id: proposal._id.toString(),
      state: 'approved',
      phase: null,
    });
    expect(res.body.proposal.decidedAt).toEqual(expect.any(String));
    const row = await ProposalModel.findById(proposal._id).lean();
    expect(row?.state).toBe('approved');
    expect(row?.orderWrittenAt).toBeDefined();
    const orders = await OrderModel.find({}).lean();
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      signalId: proposal.signalId,
      connectionId: scene.connection._id,
      side: 'buy',
      status: 'pending',
      attempts: 0,
    });
    // Good from the approval, even 40 minutes after the alert.
    expect(orders[0]?.approvedAt).toEqual(row?.decidedAt);
    expect(orders[0]?.notAfter).toEqual(new Date(row!.decidedAt!.getTime() + ORDER_VALIDITY_MS));
    const entry = await waitForAuditEntry({
      action: 'proposal.approve',
      actorUserId: scene.userId,
      outcome: 'success',
    });
    expect(entry.targetId).toBe(proposal._id.toString());
  });

  it('answers another person’s proposal, a missing one and a malformed id the same way', async () => {
    const strategy = await createStrategy();
    const mine = await manualBot('mine@example.com', strategy.id);
    const theirs = await manualBot('theirs@example.com', strategy.id);
    const proposal = await waitingProposal(theirs, strategy.id);

    const foreign = await approve(mine.cookie, proposal._id.toString());
    const missing = await approve(mine.cookie, new Types.ObjectId().toString());
    const malformed = await approve(mine.cookie, 'not-an-id');

    expect([foreign.status, missing.status, malformed.status]).toEqual([404, 404, 404]);
    expect(foreign.body).toEqual(missing.body);
    expect(await stateOf(proposal._id)).toBe('waiting');
    expect(await OrderModel.countDocuments()).toBe(0);
  });

  it('trades once when it is pressed twice, one after the other', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);

    const first = await approve(scene.cookie, proposal._id.toString());
    const second = await approve(scene.cookie, proposal._id.toString());

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('PROPOSAL_NOT_WAITING');
    expect(await OrderModel.countDocuments()).toBe(1);
  });

  it('does not overwrite a skip that lands between its reading and its decision', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);
    const create = AuditLogModel.create.bind(AuditLogModel) as (
      ...args: unknown[]
    ) => Promise<unknown>;
    // The person skips in another tab while the approval is being written to the log.
    vi.spyOn(AuditLogModel, 'create').mockImplementationOnce((async (...args: unknown[]) => {
      await ProposalModel.updateOne(
        { _id: proposal._id },
        { state: 'skipped', decidedAt: new Date() },
      );
      return create(...args);
    }) as never);

    const res = await approve(scene.cookie, proposal._id.toString());
    vi.restoreAllMocks();

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROPOSAL_NOT_WAITING');
    expect(await stateOf(proposal._id)).toBe('skipped');
    expect(await OrderModel.countDocuments()).toBe(0);
  });

  it('trades once when it is pressed twice at the same moment', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);

    const results = await Promise.all([
      approve(scene.cookie, proposal._id.toString()),
      approve(scene.cookie, proposal._id.toString()),
      approve(scene.cookie, proposal._id.toString()),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([200, 409, 409]);
    expect(await OrderModel.countDocuments()).toBe(1);
    expect(await ProposalModel.countDocuments({ state: 'approved' })).toBe(1);
  });

  it('refuses an approval and a skip that race for the same proposal: exactly one decision stands', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);

    const [approved, skipped] = await Promise.all([
      approve(scene.cookie, proposal._id.toString()),
      skip(scene.cookie, proposal._id.toString()),
    ]);

    expect([approved.status, skipped.status].sort()).toEqual([200, 409]);
    const state = await stateOf(proposal._id);
    expect(['approved', 'skipped']).toContain(state);
    expect(await OrderModel.countDocuments()).toBe(state === 'approved' ? 1 : 0);
  });

  it('refuses a proposal whose cap has passed even though the worker has not marked it expired yet', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id, { minutesAgo: 25 * 60 });

    const res = await approve(scene.cookie, proposal._id.toString());

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROPOSAL_EXPIRED');
    expect(await stateOf(proposal._id)).toBe('waiting');
    expect(await OrderModel.countDocuments()).toBe(0);
  });

  describe('refuses a proposal its bot can no longer trade', () => {
    const cases: Array<
      [
        string,
        (scene: Awaited<ReturnType<typeof manualBot>>, strategyId: string) => Promise<unknown>,
      ]
    > = [
      [
        'the bot was paused',
        (s) => ConnectionModel.updateOne({ _id: s.connection._id }, { status: 'paused' }),
      ],
      [
        'the bot became automatic',
        (s) => ConnectionModel.updateOne({ _id: s.connection._id }, { mode: 'auto' }),
      ],
      [
        'the bot moved to another sub-account',
        (s) =>
          ConnectionModel.updateOne(
            { _id: s.connection._id },
            { 'account.exchangeUid': 'another' },
          ),
      ],
      [
        'the exchange rejected the key',
        (s) => ConnectionModel.updateOne({ _id: s.connection._id }, { 'account.isUsable': false }),
      ],
      [
        'the strategy was switched off',
        (_s, strategyId) => BotModel.updateOne({ _id: strategyId }, { status: 'paused' }),
      ],
      [
        'the owner is leaving',
        (s) => UserModel.updateOne({ _id: s.userId }, { status: 'closing' }),
      ],
    ];

    it.each(cases)('when %s', async (_name, spoil) => {
      const strategy = await createStrategy();
      const scene = await manualBot('shalom@example.com', strategy.id);
      const proposal = await waitingProposal(scene, strategy.id);
      await spoil(scene, strategy.id);

      const res = await approve(scene.cookie, proposal._id.toString());

      // A closing account is turned away by the door itself (401 or 403); every other case is the proposal's own refusal.
      expect([401, 403, 409]).toContain(res.status);
      if (res.status === 409) expect(res.body.error.code).toBe('PROPOSAL_NOT_TRADABLE');
      expect(await stateOf(proposal._id)).toBe('waiting');
      expect(await OrderModel.countDocuments()).toBe(0);
    });
  });

  it('makes no decision, and says so with its own code, when the log cannot take it first', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(new Error('the log is down'));

    const res = await approve(scene.cookie, proposal._id.toString());

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PROPOSAL_NOT_RECORDED');
    expect(await stateOf(proposal._id)).toBe('waiting');
    expect(await OrderModel.countDocuments()).toBe(0);
  });

  it('keeps the decision when the order cannot be written at once: the worker finishes it, once', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);
    vi.spyOn(OrderModel, 'updateOne').mockRejectedValueOnce(new Error('the database went away'));

    const res = await approve(scene.cookie, proposal._id.toString());
    vi.restoreAllMocks();

    expect(res.status).toBe(200);
    expect(await stateOf(proposal._id)).toBe('approved');
    expect(await OrderModel.countDocuments()).toBe(0);
    expect((await ProposalModel.findById(proposal._id).lean())?.orderWrittenAt).toBeUndefined();

    await finishApprovals({ now: () => new Date() });
    await finishApprovals({ now: () => new Date() });
    expect(await OrderModel.countDocuments()).toBe(1);
  });

  it('is open to a person who has not accepted the newest documents: an approved sell is the way out of a position', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id, { side: 'sell' });
    await UserModel.updateOne(
      { _id: scene.userId },
      { $unset: { termsVersion: 1, privacyVersion: 1 } },
    );

    const list = await request(app).get('/api/proposals').set('Cookie', scene.cookie);
    const res = await approve(scene.cookie, proposal._id.toString());

    expect([list.status, res.status]).toEqual([200, 200]);
    expect(await OrderModel.countDocuments({ side: 'sell' })).toBe(1);
  });

  it('refuses a body: a decision carries nothing', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);

    for (const body of [{ side: 'sell' }, { userId: 'x' }, { price: '1' }]) {
      expect((await approve(scene.cookie, proposal._id.toString(), body)).status).toBe(400);
    }
    const notJson = await request(app)
      .post(`/api/proposals/${proposal._id.toString()}/approve`)
      .set('Cookie', scene.cookie)
      .set('Content-Type', 'text/plain')
      .send('go');
    expect(notJson.status).toBe(415);
    expect(await stateOf(proposal._id)).toBe('waiting');
  });
});

describe('POST /api/proposals/:id/skip', () => {
  it('skips a waiting proposal, sends nothing, and writes the decision to the security log', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);

    const res = await skip(scene.cookie, proposal._id.toString());

    expect(res.status).toBe(200);
    expect(res.body.proposal).toMatchObject({ state: 'skipped', phase: null });
    expect((await ProposalModel.findById(proposal._id).lean())?.decidedAt).toBeDefined();
    expect(await OrderModel.countDocuments()).toBe(0);
    const entry = await waitForAuditEntry({
      action: 'proposal.skip',
      actorUserId: scene.userId,
      outcome: 'success',
    });
    expect(entry.targetId).toBe(proposal._id.toString());
  });

  it('answers another person’s proposal like a missing one', async () => {
    const strategy = await createStrategy();
    const mine = await manualBot('mine@example.com', strategy.id);
    const theirs = await manualBot('theirs@example.com', strategy.id);
    const proposal = await waitingProposal(theirs, strategy.id);

    expect((await skip(mine.cookie, proposal._id.toString())).status).toBe(404);
    expect((await skip(mine.cookie, 'nope')).status).toBe(404);
    expect(await stateOf(proposal._id)).toBe('waiting');
  });

  it('is refused once the proposal is decided, whichever way it was decided', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);
    await approve(scene.cookie, proposal._id.toString());

    const res = await skip(scene.cookie, proposal._id.toString());

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROPOSAL_NOT_WAITING');
    expect(await stateOf(proposal._id)).toBe('approved');
  });

  it('is still possible for a bot that was just paused: whoever says no is never refused', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);
    await ConnectionModel.updateOne({ _id: scene.connection._id }, { status: 'paused' });

    expect((await skip(scene.cookie, proposal._id.toString())).status).toBe(200);
  });

  it('does not overwrite an approval that lands between its reading and its decision', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);
    const create = AuditLogModel.create.bind(AuditLogModel) as (
      ...args: unknown[]
    ) => Promise<unknown>;
    // The person approves in another tab while the skip is being written to the log.
    vi.spyOn(AuditLogModel, 'create').mockImplementationOnce((async (...args: unknown[]) => {
      await ProposalModel.updateOne(
        { _id: proposal._id },
        { state: 'approved', decidedAt: new Date() },
      );
      return create(...args);
    }) as never);

    const res = await skip(scene.cookie, proposal._id.toString());
    vi.restoreAllMocks();

    expect(res.status).toBe(409);
    expect(await stateOf(proposal._id)).toBe('approved');
  });

  it('makes no decision when the log cannot take it first', async () => {
    const strategy = await createStrategy();
    const scene = await manualBot('shalom@example.com', strategy.id);
    const proposal = await waitingProposal(scene, strategy.id);
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(new Error('the log is down'));

    const res = await skip(scene.cookie, proposal._id.toString());

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PROPOSAL_NOT_RECORDED');
    expect(await stateOf(proposal._id)).toBe('waiting');
  });
});

describe('DELETE /api/connections/:id - the proposals of a bot go with it', () => {
  it('erases that bot’s proposals, of every state, and no other bot’s', async () => {
    const strategy = await createStrategy();
    const mine = await manualBot('mine@example.com', strategy.id);
    const theirs = await manualBot('theirs@example.com', strategy.id);
    const waiting = await waitingProposal(mine, strategy.id);
    const olderSignal = await seedSignal(new Types.ObjectId(strategy.id), {
      receivedAt: new Date(Date.now() - 90 * 60_000),
      status: 'completed',
    });
    const older = await seedProposal(mine.connection, olderSignal, { state: 'skipped' });
    const kept = await waitingProposal(theirs, strategy.id);

    const res = await request(app)
      .delete(`/api/connections/${mine.connection._id.toString()}`)
      .set('Cookie', mine.cookie);

    expect(res.status).toBe(204);
    expect(await ProposalModel.findById(waiting._id)).toBeNull();
    expect(await ProposalModel.findById(older._id)).toBeNull();
    expect(await ProposalModel.findById(kept._id)).not.toBeNull();
  });
});
