import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createExchangeAdapterRegistry, ExchangeAdapterError } from '../../../exchanges/adapter.js';
import { ExchangeOrderError } from '../../../exchanges/exchange-order.types.js';
import { ConnectionModel, OrderModel, SignalModel } from '../../../platform/db/models.js';
import {
  seedBot,
  seedSignal,
  seedStrategy,
  seedUser,
  TEST_CREDENTIALS,
  testEncryptionKey,
} from '../../../test/engine-fixtures.js';
import { createFakeExchange } from '../../../test/fake-exchange.js';
import {
  createEngineHarness,
  NO_KEY_NOTICE,
  NO_REAL_MONEY,
  T0,
} from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import {
  NOT_FOUND_PROOF_MS,
  ORDER_VALIDITY_MS,
  RECHECK_AFTER_MS,
  OUTAGE_RETRY_DELAYS_MS,
  UNCONFIRMED_AFTER_MS,
} from '../engine.constants.js';
import { MailOutboxModel } from '../../mail-outbox/outbox.model.js';
import { fanOutSignal } from '../fan-out/fan-out-signal.js';
import { createResumeHeldOrder } from '../../orders/held/use-cases/resume.js';
import { runOrders } from './run-orders.js';

useMemoryMongo();

const {
  scene,
  sentLongAgo,
  lines,
  audits,
  keyNotices,
  logger,
  audit,
  now,
  advance,
  setClock,
  reset,
} = createEngineHarness();
beforeEach(reset);

describe('an automatic buy', () => {
  it('spends all the dollars, once, with the bot key opened for this step, and records the fill', async () => {
    const t = await scene();

    const result = await t.run();

    expect(result.bots).toBe(1);
    expect(t.exchange.placements).toHaveLength(1);
    expect(t.exchange.placements[0]).toMatchObject({
      side: 'buy',
      symbol: 'BTCUSDT',
      amount: '100',
      clientOrderId: t.order.clientOrderId,
      credentials: TEST_CREDENTIALS,
    });
    expect(await t.reload()).toMatchObject({
      status: 'filled',
      attempts: 1,
      requestedQuoteQuantity: '100',
      executedQuantity: '100',
      executedQuoteQuantity: '100',
      averagePrice: '1',
      exchangeOrderId: 'ex-1',
      // The coins come from the exchange's own rules of the symbol, written with the send (docs/engine.md, ADR-12).
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
    });
    expect((await t.reload())?.completedAt).toEqual(T0);
    expect((await t.reload())?.submittedAt).toEqual(T0);
    const bot = await t.reloadBot();
    expect(bot?.lastTradeAt).toEqual(T0);
    expect(bot?.signalLockUntil).toBeUndefined();
  });

  it('trades once however many times the worker looks again', async () => {
    const t = await scene();

    await t.run();
    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
  });

  it('fails with "no dollars" when the account has none, sends nothing, records it, and leaves the bot on', async () => {
    const t = await scene({ balances: { USDT: '0', BTC: '0' } });

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({
      status: 'failed',
      failureKind: 'insufficient_balance',
    });
    expect(audits.map((entry) => entry.action)).toContain('connection.order_failed');
    expect((await t.reloadBot())?.status).toBe('active');
  });

  it('tells its owner, by a mail in the outbox, that the buy failed for lack of dollars - once, with the moment it failed', async () => {
    const t = await scene({ balances: { USDT: '0', BTC: '0' } });

    await t.run();
    advance(60_000);
    await t.run();
    await t.run();

    const rows = await MailOutboxModel.find({}).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'buy_failed_no_funds',
      status: 'queued',
      userId: t.order.userId,
      subjectId: t.order._id,
      occurredAt: T0,
    });
  });

  it('tells its owner too when the exchange is the one that refused the buy for lack of dollars', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'refuse', kind: 'insufficient_balance' }];

    await t.run();

    expect(await t.reload()).toMatchObject({
      status: 'rejected',
      failureKind: 'insufficient_balance',
    });
    expect(await MailOutboxModel.countDocuments({ kind: 'buy_failed_no_funds' })).toBe(1);
  });

  it('tells nobody about a sell that the exchange refused for lack of the coin, nor about a failure of another kind', async () => {
    const sell = await scene({ side: 'sell', balances: { USDT: '0', BTC: '2' } });
    sell.exchange.script = [{ type: 'refuse', kind: 'insufficient_balance' }];
    await sell.run();
    expect(await sell.reload()).toMatchObject({ status: 'rejected' });

    await OrderModel.deleteMany({});
    await SignalModel.deleteMany({});
    await ConnectionModel.deleteMany({});
    const unsupported = await scene();
    unsupported.exchange.rules = null;
    await unsupported.run();
    expect(await unsupported.reload()).toMatchObject({
      status: 'failed',
      failureKind: 'symbol_unsupported',
    });

    expect(await MailOutboxModel.countDocuments({})).toBe(0);
  });

  it('fails as unsupported for a symbol the exchange does not list', async () => {
    const t = await scene();
    t.exchange.rules = null;

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'failed', failureKind: 'symbol_unsupported' });
  });
});

describe('an automatic sell', () => {
  it('sells all the coin, cut down to the step', async () => {
    const t = await scene({ side: 'sell', balances: { USDT: '0', BTC: '2' } });

    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(t.exchange.placements[0]).toMatchObject({ side: 'sell', amount: '2' });
    expect(await t.reload()).toMatchObject({ status: 'filled', requestedQuantity: '2' });
  });

  it('skips, and never buys, when there is nothing to sell', async () => {
    const t = await scene({ side: 'sell', balances: { USDT: '500', BTC: '0' } });

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'nothing_to_sell' });
  });
});

describe('a crash or a lost reply never makes a second order', () => {
  it('the intent was written and the request never went: it asks, finds nothing, WAITS until nothing can arrive, then sends once', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);

    await t.run();
    expect(t.exchange.placements).toHaveLength(0);
    const waiting = await t.reload();
    expect(waiting?.status).toBe('submitted');
    expect(waiting?.nextAttemptAt).toEqual(new Date(T0.getTime() - 5_000 + NOT_FOUND_PROOF_MS));

    advance(10_000);
    await t.run();
    expect(t.exchange.placements).toHaveLength(0);

    // The proof time has passed and the exchange has none: the order goes back to pending, and this step ends there ...
    advance(25_000);
    await t.run();
    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('pending');

    // ... and the next step sends it, as the head of the bot's queue.
    await t.run();
    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 2 });
    expect(t.exchange.fills).toHaveLength(1);
  });

  it('the request went and the worker died: the exchange has the order, so it is recorded and NOTHING is sent', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);
    t.exchange.orders.set(t.order.clientOrderId, {
      exchangeOrderId: 'ex-77',
      clientOrderId: t.order.clientOrderId,
      symbol: 'BTCUSDT',
      side: 'buy',
      state: 'filled',
      executedQuantity: '100',
      executedQuoteAmount: '100',
      averagePrice: '1',
      commissions: [{ asset: 'BTC', amount: '0.1' }],
    });

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({
      status: 'filled',
      exchangeOrderId: 'ex-77',
      executedQuantity: '100',
      commission: { amount: '0.1', asset: 'BTC' },
    });
  });

  it('the reply was lost: the next step finds the order on the exchange - one order in the end', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'reply_lost' }];

    await t.run();
    expect(t.exchange.placements).toHaveLength(1);
    expect((await t.reload())?.status).toBe('submitted');

    advance(OUTAGE_RETRY_DELAYS_MS[0]!);
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(t.exchange.fills).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 1 });
  });

  it('an unknown outcome with nothing placed: it waits out the proof time and sends again with the SAME id - one order on the exchange', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'never_placed' }];

    await t.run();
    advance(2_000);
    await t.run();
    expect(t.exchange.placements).toHaveLength(1);

    advance(NOT_FOUND_PROOF_MS + 1_000);
    await t.run();
    expect(t.exchange.placements).toHaveLength(1);
    // It waited through a failure of its exchange: it is judged on a step of its own, and sent on the next.
    await t.run();
    expect(t.exchange.placements).toHaveLength(1);
    await t.run();

    expect(t.exchange.placements).toHaveLength(2);
    expect(new Set(t.exchange.placements.map((p) => p.clientOrderId)).size).toBe(1);
    expect(t.exchange.fills).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 2 });
  });

  it('the exchange shows the order late: nothing is sent while it is not visible, and it is recorded once it is', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'hidden' }];

    await t.run();
    advance(2_000);
    await t.run();
    expect(t.exchange.placements).toHaveLength(1);
    expect((await t.reload())?.status).toBe('submitted');

    t.exchange.reveal();
    advance(NOT_FOUND_PROOF_MS);
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(t.exchange.fills).toHaveLength(1);
    expect((await t.reload())?.status).toBe('filled');
  });

  it('two workers at the same moment send one order', async () => {
    const t = await scene();

    await Promise.all([t.run(), t.run(), t.run()]);

    expect(t.exchange.placements).toHaveLength(1);
    expect((await t.reload())?.status).toBe('filled');
  });
});

describe('what the exchange says when it refuses', () => {
  it('a refusal that proves no order exists ends it as rejected, with our kind, and puts it on the record', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'refuse', kind: 'insufficient_balance' }];

    await t.run();

    expect(await t.reload()).toMatchObject({
      status: 'rejected',
      failureKind: 'insufficient_balance',
    });
    expect(audits.map((entry) => entry.action)).toEqual(['connection.order_failed']);
  });

  it.each(['invalid_credentials', 'permission_denied'] as const)(
    'a key the exchange rejects (%s) stops the bot for its key, hands the order to its owner, tells them twice (the stop, the order) and is on the record',
    async (kind) => {
      const t = await scene();
      t.exchange.script = [{ type: 'refuse', kind }];

      await t.run();

      // Not rejected: the exchange refused the key, not the order, and the owner decides what becomes of it (docs/engine.md, ADR-10).
      const order = await t.reload();
      expect(order).toMatchObject({ status: 'held', heldReason: 'key_rejected', heldAt: now() });
      expect(order?.failureKind).toBeUndefined();
      expect(order?.completedAt).toBeUndefined();
      const bot = await t.reloadBot();
      expect(bot?.account.isUsable).toBe(false);
      expect(bot?.account.lastErrorAt).toEqual(now());
      // The bot is stopped, not just marked: replacing the key must not make it trade again by itself.
      expect(bot?.status).toBe('paused');
      expect(bot?.pauseReason).toBe('key_rejected');
      expect(keyNotices).toEqual([t.bot._id.toString()]);
      expect(audits.map((entry) => entry.action).sort()).toEqual([
        'connection.key_rejected',
        'connection.order_held',
      ]);
      expect(audits.find((entry) => entry.action === 'connection.key_rejected')).toMatchObject({
        outcome: 'failure',
        targetId: t.bot._id.toString(),
        metadata: { source: 'order', reason: kind, paused: true, orderId: t.order._id.toString() },
      });
      expect(audits.find((entry) => entry.action === 'connection.order_held')).toMatchObject({
        targetId: t.bot._id.toString(),
        metadata: { orderId: t.order._id.toString(), reason: 'key_rejected' },
      });
      const mails = await MailOutboxModel.find({ kind: 'order_held' }).lean();
      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({
        reason: 'key_rejected',
        userId: t.order.userId,
        subjectId: t.order._id,
        occurredAt: now(),
      });
    },
  );

  it('the order of a refused key goes out exactly once after the owner replaces the key, turns the bot on and renews it', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'refuse', kind: 'invalid_credentials' }];
    await t.run();
    expect((await t.reload())?.status).toBe('held');
    const resume = createResumeHeldOrder({ audit, now });
    const meta = { ip: '127.0.0.1', userAgent: 'test' };

    // Renewing is refused while the bot is paused for its key: the stop is the owner's to undo first.
    await expect(resume(t.order._id.toString(), t.user._id.toString(), meta)).rejects.toThrow();
    expect((await t.reload())?.status).toBe('held');

    // The owner replaces the key (the account is usable again) and turns the bot on.
    await ConnectionModel.updateOne(
      { _id: t.bot._id },
      { status: 'active', 'account.isUsable': true, $unset: { pauseReason: 1 } },
    );
    advance(60_000);
    await t.run();
    expect((await t.reload())?.status).toBe('held');
    expect(t.exchange.placements).toHaveLength(1);

    await resume(t.order._id.toString(), t.user._id.toString(), meta);
    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(2);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 2 });
    expect((await t.reload())?.heldReason).toBeUndefined();
  });

  it('a held order of a refused key is not sent again, and the worker leaves it alone while its owner has not decided', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'refuse', kind: 'invalid_credentials' }];

    await t.run();
    advance(60_000);
    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect((await t.reload())?.status).toBe('held');
    expect(await MailOutboxModel.countDocuments({ kind: 'order_held' })).toBe(1);
  });

  it('a key refused for a bot its owner had already stopped ends the order as rejected: nothing was stopped here, so nothing is held or told', async () => {
    const t = await scene();
    // The owner pauses the bot while the order is on its way; the refusal that comes back stops nothing.
    vi.spyOn(t.exchange.adapter, 'placeMarketBuy').mockImplementation(async () => {
      await ConnectionModel.collection.updateOne(
        { _id: t.bot._id },
        { $set: { status: 'paused', pauseReason: 'user' } },
      );
      throw new ExchangeOrderError('invalid_credentials', false);
    });

    await t.run();

    expect(await t.reload()).toMatchObject({
      status: 'rejected',
      failureKind: 'invalid_credentials',
    });
    expect((await t.reloadBot())?.account.isUsable).toBe(false);
    expect(keyNotices).toEqual([]);
    expect(audits.map((entry) => entry.action)).not.toContain('connection.order_held');
    expect(await MailOutboxModel.countDocuments({ kind: 'order_held' })).toBe(0);
  });

  it('a key refused on the READ of a sent order is not held: a read changes nothing, the order stays sent and the bot is not stopped by it', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 600);
    vi.spyOn(t.exchange.adapter, 'getOrderByClientId').mockRejectedValue(
      new ExchangeAdapterError('invalid_credentials'),
    );

    await t.run();

    expect((await t.reload())?.status).toBe('submitted');
    expect((await t.reload())?.heldReason).toBeUndefined();
    expect((await t.reloadBot())?.status).toBe('active');
    expect(keyNotices).toEqual([]);
    expect(audits.map((entry) => entry.action)).not.toContain('connection.order_held');
    expect(await MailOutboxModel.countDocuments({ kind: 'order_held' })).toBe(0);
  });

  it('a key the exchange refused is not held against a bot that has a new key by then: the order ends, the bot keeps running, nobody is told', async () => {
    const t = await scene();
    // The owner replaces the key while the order is on its way to the exchange; the refusal that comes back is the old key's.
    vi.spyOn(t.exchange.adapter, 'placeMarketBuy').mockImplementation(async () => {
      await ConnectionModel.collection.updateOne(
        { _id: t.bot._id },
        { $set: { 'account.apiKeyEncrypted.iv': 'bmV3LWtleS1pdg==' } },
      );
      throw new ExchangeOrderError('invalid_credentials', false);
    });

    await t.run();

    expect(await t.reload()).toMatchObject({
      status: 'rejected',
      failureKind: 'invalid_credentials',
    });
    const bot = await t.reloadBot();
    expect(bot).toMatchObject({ status: 'active' });
    expect(bot?.pauseReason).toBeUndefined();
    expect(bot?.account.isUsable).toBe(true);
    expect(keyNotices).toEqual([]);
    expect(audits.map((entry) => entry.action)).not.toContain('connection.key_rejected');
    expect(audits.map((entry) => entry.action)).not.toContain('connection.order_held');
    expect(await MailOutboxModel.countDocuments({ kind: 'order_held' })).toBe(0);
  });

  it('a busy exchange: the order goes back to pending and is never failed for it; its market waits and nothing more is sent', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'refuse', kind: 'transient' }];

    await t.run();
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'pending', attempts: 1, exchangeFailures: 1 });
    expect(audits.map((entry) => entry.action)).not.toContain('connection.order_failed');

    // Its check answers after the first wait, and the same order goes again with the same id.
    advance(OUTAGE_RETRY_DELAYS_MS[0]!);
    await t.run();

    expect(t.exchange.placements).toHaveLength(2);
    expect(new Set(t.exchange.placements.map((p) => p.clientOrderId)).size).toBe(1);
    expect(await t.reload()).toMatchObject({ status: 'filled', attempts: 2 });
  });

  it('an order the exchange closes with part of it filled is partially filled', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'closed', executedQuantity: '40' }];

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'partially_filled', executedQuantity: '40' });
    expect((await t.reloadBot())?.lastTradeAt).toEqual(T0);
  });

  it('an order the exchange closes with nothing filled is rejected, and says so on the record', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'closed', executedQuantity: '0' }];

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'rejected', error: 'closed_unfilled' });
    expect((await t.reloadBot())?.lastTradeAt).toBeUndefined();
    expect(audits.map((entry) => entry.action)).toContain('connection.order_failed');
  });
});

describe('an order the exchange still has open, or cannot be asked about', () => {
  it('an open order is not over: it stays sent and is asked about again, and ends unconfirmed only after a long time', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'open' }];

    await t.run();
    const waiting = await t.reload();
    expect(waiting?.status).toBe('submitted');
    expect(waiting?.nextAttemptAt).toEqual(new Date(T0.getTime() + RECHECK_AFTER_MS));

    advance(UNCONFIRMED_AFTER_MS);
    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'still_open' });
    expect(audits.map((entry) => entry.action)).toContain('connection.order_unconfirmed');
    expect(t.exchange.placements).toHaveLength(1);
  });

  it('a sent order that cannot be asked about stays sent and is asked again; after a long time it is unconfirmed - never "no trade"', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);
    t.exchange.failReads = true;
    // An answer we cannot read says nothing about the exchange: it is not an outage.
    t.exchange.failureReason = 'unknown';

    await t.run();
    const waiting = await t.reload();
    expect(waiting?.status).toBe('submitted');
    expect(waiting?.nextAttemptAt).toEqual(new Date(T0.getTime() + RECHECK_AFTER_MS));

    advance(UNCONFIRMED_AFTER_MS);
    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'unconfirmed', error: 'could_not_ask' });
    expect(t.exchange.placements).toHaveLength(0);
  });

  it('before a first send, a failure to read the rules or the balance costs nothing: nothing is sent, and it tries again soon', async () => {
    const t = await scene();
    t.exchange.failFacts = true;
    t.exchange.failureReason = 'unknown';

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    const waiting = await t.reload();
    expect(waiting?.status).toBe('pending');
    expect(waiting?.nextAttemptAt).toEqual(new Date(T0.getTime() + RECHECK_AFTER_MS));

    t.exchange.failFacts = false;
    advance(RECHECK_AFTER_MS);
    await t.run();
    expect((await t.reload())?.status).toBe('filled');
  });
});

describe('an order that no longer applies', () => {
  it('is skipped, never sent, once its validity has passed', async () => {
    const t = await scene();
    setClock(new Date(t.order.notAfter.getTime() + 1_000));

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'stale' });
    expect(ORDER_VALIDITY_MS).toBe(t.order.notAfter.getTime() - t.order.signalReceivedAt.getTime());
  });

  it('is sent at the last moment of its validity', async () => {
    const t = await scene();
    setClock(t.order.notAfter);

    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
  });

  it('is NOT made stale by its age once it was sent: it is asked about, and recorded', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);
    t.exchange.orders.set(t.order.clientOrderId, {
      exchangeOrderId: 'ex-9',
      clientOrderId: t.order.clientOrderId,
      symbol: 'BTCUSDT',
      side: 'buy',
      state: 'filled',
      executedQuantity: '100',
      executedQuoteAmount: '100',
      averagePrice: '1',
      commissions: [],
    });
    setClock(new Date(t.order.notAfter.getTime() + 60 * 60_000));

    await t.run();

    expect((await t.reload())?.status).toBe('filled');
  });

  it('waits while an earlier signal of its strategy is not over, and goes out when it is', async () => {
    const t = await scene();
    const earlier = await seedSignal(t.strategy._id, {
      receivedAt: new Date(T0.getTime() - 120_000),
      status: 'processing',
    });

    await t.run();
    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.status).toBe('pending');

    await SignalModel.updateOne({ _id: earlier._id }, { status: 'completed' });
    await t.run();
    expect(t.exchange.placements).toHaveLength(1);
  });

  it('is no longer held back by an earlier signal that failed for good', async () => {
    const t = await scene();
    await seedSignal(t.strategy._id, {
      receivedAt: new Date(T0.getTime() - 120_000),
      status: 'failed',
    });

    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
  });

  it('is skipped when its owner is suspended', async () => {
    const t = await scene();
    await t.user.updateOne({ status: 'suspended' });

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'owner_inactive' });
  });

  it.each([
    ['paused', { status: 'paused' }, 'bot_not_active'],
    ['disabled', { status: 'disabled' }, 'bot_not_active'],
    ['on an account the exchange rejected', { 'account.isUsable': false }, 'account_unusable'],
    [
      'moved to another sub-account',
      { 'account.exchangeUid': 'another-account' },
      'account_changed',
    ],
  ])('is skipped when the bot is %s before the send', async (_name, change, reason) => {
    const t = await scene();
    await ConnectionModel.updateOne({ _id: t.bot._id }, change);

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: reason });
  });

  it('is skipped when the bot was deleted', async () => {
    const t = await scene();
    await ConnectionModel.deleteOne({ _id: t.bot._id });

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'connection_gone' });
  });

  it('a SENT order whose bot moved to another account cannot be asked about, so it is unconfirmed - never "no trade"', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);
    await ConnectionModel.updateOne(
      { _id: t.bot._id },
      { 'account.exchangeUid': 'another-account' },
    );

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({
      status: 'unconfirmed',
      error: 'account_changed',
    });
    expect(audits.map((entry) => entry.action)).toContain('connection.order_unconfirmed');
  });

  it('a SENT order of a bot that was paused is still asked about', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);
    await ConnectionModel.updateOne({ _id: t.bot._id }, { status: 'paused' });
    t.exchange.orders.set(t.order.clientOrderId, {
      exchangeOrderId: 'ex-5',
      clientOrderId: t.order.clientOrderId,
      symbol: 'BTCUSDT',
      side: 'buy',
      state: 'filled',
      executedQuantity: '100',
      executedQuoteAmount: '100',
      averagePrice: '1',
      commissions: [],
    });

    await t.run();

    expect((await t.reload())?.status).toBe('filled');
  });
});

describe("the order of one bot's signals", () => {
  it('a sell does not overtake the buy it closes: while the buy waits for a retry the sell waits too', async () => {
    const t = await scene();
    const sellSignal = await seedSignal(t.strategy._id, {
      action: 'sell',
      receivedAt: new Date(T0.getTime() - 30_000),
      status: 'processing',
    });
    await fanOutSignal({ signal: sellSignal, now });
    // The buy waits for a retry that is not about the exchange (a reply that cannot be read).
    t.exchange.failFacts = true;
    t.exchange.failureReason = 'unknown';

    await t.run();
    await t.run();
    expect(t.exchange.placements).toHaveLength(0);

    t.exchange.failFacts = false;
    advance(RECHECK_AFTER_MS);
    await t.run();
    expect(t.exchange.placements.map((p) => p.side)).toEqual(['buy']);
    expect((await t.reload())?.status).toBe('filled');

    await t.run();
    expect(t.exchange.placements.map((p) => p.side)).toEqual(['buy', 'sell']);
    const sell = await OrderModel.findOne({ signalId: sellSignal._id });
    expect(sell?.status).toBe('filled');
  });

  it('different bots never wait for each other', async () => {
    const t = await scene();
    const otherUser = await seedUser();
    const other = await seedBot({
      userId: otherUser._id,
      strategyId: t.strategy._id,
      createdAt: new Date(T0.getTime() - 3_600_000),
    });
    const signal = await SignalModel.findById(t.signal._id);
    await SignalModel.updateOne({ _id: signal!._id }, { status: 'processing' });
    await fanOutSignal({ signal: signal!, now });
    // The first bot's order is refused for its own sake; the other bot's goes through in the same tick.
    t.exchange.script = [{ type: 'refuse', kind: 'insufficient_balance' }];

    await t.run();

    const orders = await OrderModel.find({ signalId: t.signal._id }).lean();
    const byBot = new Map(orders.map((order) => [order.connectionId.toString(), order.status]));
    expect([...byBot.values()].sort()).toEqual(['filled', 'rejected']);
    expect(byBot.size).toBe(2);
    expect(other).toBeDefined();
  });
});

describe('the keys', () => {
  it('writes nothing of a key, a secret or a failure to the log - even for a failure it cannot classify', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'plain_error' }];

    await t.run();
    advance(2_000);
    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    const written = lines.join('\n');
    expect(written).not.toContain(TEST_CREDENTIALS.apiKey);
    expect(written).not.toContain(TEST_CREDENTIALS.apiSecret);
    expect(written).not.toContain('SIGNED-SECRET');
    expect(written).not.toContain('signature');
    expect(written).toContain('unclassified');
    // The record of the audit log has no key or text either.
    expect(JSON.stringify(audits)).not.toContain(TEST_CREDENTIALS.apiKey);
  });

  it('never trades with a key that does not open (a copy from another bot, or tampered): the order fails, ours to fix, and nothing is sent', async () => {
    const t = await scene();
    await ConnectionModel.collection.updateOne(
      { _id: t.bot._id },
      { $set: { 'account.apiKeyEncrypted.ciphertext': 'AAAA' } },
    );

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({
      status: 'failed',
      failureKind: 'unknown',
      error: 'keys_unreadable',
    });
    expect((await t.reloadBot())?.signalLockUntil).toBeUndefined();
  });

  it('gives the bot back after every step, however it ended', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'plain_error' }];

    await t.run();

    expect((await t.reloadBot())?.signalLockUntil).toBeUndefined();
  });
});

describe('a bot made manual after its order was written', () => {
  it('does not send an automatic order that was never sent: the owner asked that nothing goes out without them', async () => {
    const t = await scene();
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'mode_changed' });
  });

  it('does not send it either when the order was waiting for a retry', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'refuse', kind: 'transient' }];
    await t.run();
    expect((await t.reload())?.status).toBe('pending');
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });
    advance(10_000);

    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'mode_changed' });
  });

  it('still sends an order that came from the owner’s approval, whatever the mode is now', async () => {
    const t = await scene();
    await OrderModel.updateOne({ _id: t.order._id }, { approvedAt: T0 });
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });

    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect((await t.reload())?.status).toBe('filled');
  });

  it('still asks the exchange about an order that was already sent', async () => {
    const t = await scene();
    await sentLongAgo(t.order._id, 5);
    await ConnectionModel.updateOne({ _id: t.bot._id }, { mode: 'manual' });

    await t.run();

    expect(t.exchange.placements).toHaveLength(0);
    expect((await t.reload())?.skipReason).not.toBe('mode_changed');
  });
});

describe('a bot with no mode, or a manual one', () => {
  it('is never TRADED by the worker: a manual bot gets a proposal and no order, so there is nothing to run', async () => {
    const strategy = await seedStrategy();
    const user = await seedUser();
    const exchange = createFakeExchange();
    await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      mode: 'manual',
      createdAt: new Date(T0.getTime() - 3_600_000),
    });
    const signal = await seedSignal(strategy._id, {
      receivedAt: new Date(T0.getTime() - 60_000),
      status: 'processing',
    });

    const fanned = await fanOutSignal({ signal, now });
    const result = await runOrders({
      adapters: createExchangeAdapterRegistry([exchange.adapter]),
      encryptionKey: testEncryptionKey(),
      logger,
      audit,
      realMoney: NO_REAL_MONEY,
      notifyKeyRejected: NO_KEY_NOTICE,
      now,
    });

    expect(fanned.ordersCreated).toBe(0);
    expect(result.bots).toBe(0);
    expect(exchange.placements).toHaveLength(0);
  });

  it('does nothing at all for an exchange with no adapter switched on', async () => {
    const t = await scene();

    const result = await runOrders({
      adapters: createExchangeAdapterRegistry([]),
      encryptionKey: testEncryptionKey(),
      logger,
      audit,
      realMoney: NO_REAL_MONEY,
      notifyKeyRejected: NO_KEY_NOTICE,
      now,
    });

    expect(result.bots).toBe(0);
    expect((await t.reload())?.status).toBe('pending');
  });
});

describe('the balance reader is told when an order of the bot ends', () => {
  it('a filled order marks the bot due for a reading at that moment, in the same write as its last trade', async () => {
    const t = await scene();
    expect((await t.reloadBot())?.account.balanceDueAt).toBeUndefined();

    await t.run();

    const bot = await t.reloadBot();
    expect(bot?.lastTradeAt).toEqual(now());
    expect(bot?.account.balanceDueAt).toEqual(now());
  });

  it('an order that did not trade marks nothing: the account holds what it held', async () => {
    const t = await scene({ balances: { USDT: '0', BTC: '0' } });

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'failed' });
    expect((await t.reloadBot())?.account.balanceDueAt).toBeUndefined();
  });

  it('an order the exchange closed with nothing filled marks the bot too: the funds it locked while it was open are free again', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'closed', executedQuantity: '0' }];

    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'rejected', error: 'closed_unfilled' });
    expect((await t.reloadBot())?.account.balanceDueAt).toEqual(now());
  });

  it('an order that is still open marks nothing yet, and one that ends unconfirmed marks the bot - it may have traded', async () => {
    const t = await scene();
    t.exchange.script = [{ type: 'open' }];

    await t.run();
    expect((await t.reloadBot())?.account.balanceDueAt).toBeUndefined();

    advance(UNCONFIRMED_AFTER_MS);
    await t.run();

    expect(await t.reload()).toMatchObject({ status: 'unconfirmed' });
    expect((await t.reloadBot())?.account.balanceDueAt).toEqual(now());
  });
});
