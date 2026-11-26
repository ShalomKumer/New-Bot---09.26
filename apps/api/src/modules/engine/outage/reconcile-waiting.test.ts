import { beforeEach, describe, expect, it } from 'vitest';
import { createRealMoneyGate } from '../../connections/network/real-money-gate.js';
import {
  BotModel,
  ConnectionModel,
  ExchangeHealthModel,
  OrderModel,
  UserModel,
} from '../../../platform/db/models.js';
import { createEngineHarness, NO_REAL_MONEY } from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { reportOutage } from '../../exchange-health/exchange-health.js';
import { HELD_PER_TICK, OUTAGE_RETRY_DELAYS_MS } from '../engine.constants.js';
import { runOrders } from '../execution/run-orders.js';
import { reconcileWaiting } from './reconcile-waiting.js';
import { runOutageStage } from './run-outage.js';

useMemoryMongo();

const { scene, now, advance, reset } = createEngineHarness();
beforeEach(async () => {
  reset();
  await ExchangeHealthModel.syncIndexes();
});

type Scene = Awaited<ReturnType<typeof scene>>;

/** The scene's order, waiting for its owner. */
const held = async (t: Scene): Promise<void> => {
  await OrderModel.updateOne({ _id: t.order._id }, { status: 'held', heldAt: now() });
};

describe('an order that waits for its owner', () => {
  it('stays while its bot can still trade it', async () => {
    const t = await scene();
    await held(t);

    await reconcileWaiting(t.dependencies);

    expect((await t.reload())?.status).toBe('held');
    expect((await t.reload())?.heldCheckedAt).toEqual(now());
  });

  it.each([
    ['the bot was paused', { status: 'paused' }, 'bot_not_active'],
    ['the bot was made manual', { mode: 'manual' }, 'mode_changed'],
    ['the exchange rejected the key', { 'account.isUsable': false }, 'account_unusable'],
    ['the bot moved to another account', { 'account.exchangeUid': 'another' }, 'account_changed'],
  ])('is closed when %s', async (_name, change, reason) => {
    const t = await scene();
    await held(t);
    await ConnectionModel.updateOne({ _id: t.bot._id }, change);

    await reconcileWaiting(t.dependencies);

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: reason });
  });

  it('is closed when its strategy is switched off', async () => {
    const t = await scene();
    await held(t);
    await BotModel.updateOne({ _id: t.strategy._id }, { status: 'inactive' });

    await reconcileWaiting(t.dependencies);

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'bot_not_active' });
  });

  it('is closed when its owner is suspended', async () => {
    const t = await scene();
    await held(t);
    await UserModel.updateOne({ _id: t.user._id }, { status: 'suspended' });

    await reconcileWaiting(t.dependencies);

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'owner_inactive' });
  });

  it('is kept as history when its owner deleted the bot', async () => {
    const t = await scene();
    await held(t);
    await ConnectionModel.deleteOne({ _id: t.bot._id });

    await reconcileWaiting(t.dependencies);

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'connection_gone' });
  });

  it('is erased when its bot and its owner are both gone', async () => {
    const t = await scene();
    await held(t);
    await ConnectionModel.deleteOne({ _id: t.bot._id });
    await UserModel.deleteOne({ _id: t.user._id });

    await reconcileWaiting(t.dependencies);

    expect(await t.reload()).toBeNull();
  });

  it('is looked at in turn, however many wait: none is left out for ever', async () => {
    const t = await scene();
    await held(t);
    const original = (await t.reload())!;
    await OrderModel.insertMany(
      Array.from({ length: HELD_PER_TICK }, (_, i) => ({
        ...original,
        _id: undefined,
        signalId: new (original.signalId.constructor as new () => unknown)(),
        clientOrderId: `held-${String(i)}`,
      })),
    );
    // The scene's own order was looked at last; every other one was never looked at.
    await OrderModel.updateOne({ _id: t.order._id }, { heldCheckedAt: now() });
    await ConnectionModel.updateOne({ _id: t.bot._id }, { status: 'paused' });

    await reconcileWaiting(t.dependencies);
    expect((await t.reload())?.status).toBe('held');
    advance(1_000);
    await reconcileWaiting(t.dependencies);

    expect((await t.reload())?.status).toBe('skipped');
  });
});

describe('a ban', () => {
  it('is down at once, and nothing is asked before it ends', async () => {
    const t = await scene();
    const banned = 20 * 60_000;
    await reportOutage({
      market: { exchange: 'binance', network: 'testnet' },
      retryAfterMs: banned,
      now: now(),
    });
    expect((await ExchangeHealthModel.findOne().lean())?.state).toBe('down');

    advance(banned - 1);
    await t.run();
    expect(t.exchange.pings).toBe(0);
    advance(1);
    await t.run();

    expect(t.exchange.pings).toBe(1);
    expect((await t.reload())?.status).toBe('filled');
  });
});

describe('an order of the real market released after an outage', () => {
  it('is still held to the owner of real money: with no owner named it is skipped and never sent', async () => {
    const t = await scene({ network: 'mainnet' });
    await reportOutage({ market: { exchange: 'binance', network: 'mainnet' }, now: now() });
    advance(OUTAGE_RETRY_DELAYS_MS[0]!);

    await runOutageStage({ ...t.dependencies, realMoney: NO_REAL_MONEY } as never);
    await runOrders({
      ...t.dependencies,
      realMoney: createRealMoneyGate({ ownerId: undefined }),
    });

    expect(await t.reload()).toMatchObject({
      status: 'skipped',
      skipReason: 'real_money_not_allowed',
    });
    expect(t.exchange.placements).toHaveLength(0);
  });
});
