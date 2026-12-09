import { beforeEach, describe, expect, it } from 'vitest';
import { createExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import { ConnectionModel, OrderModel } from '../../../platform/db/models.js';
import { ExchangeOrderError } from '../../../exchanges/exchange-order.types.js';
import { TEST_CREDENTIALS } from '../../../test/engine-fixtures.js';
import { createFakeExchange } from '../../../test/fake-exchange.js';
import {
  createEngineHarness,
  NO_KEY_NOTICE,
  NO_REAL_MONEY,
  OPEN_REAL_MONEY,
} from '../../../test/engine-scene.js';
import { UserModel } from '../../users/user.model.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { OUTAGE_RETRY_DELAYS_MS } from '../engine.constants.js';
import { createMarketReporter } from '../outage/market-reporter.js';
import { handleRefusal } from './handle-refusal.js';
import { runOrders } from './run-orders.js';

useMemoryMongo();

const { scene, advance, reset, logger, audit, now } = createEngineHarness();
beforeEach(reset);

describe('the market of an order', () => {
  it('is sent by the adapter of its own market: an order of the real market goes to the real market’s exchange', async () => {
    const t = await scene({ network: 'mainnet' });

    await t.run();

    expect(t.exchange.placements).toHaveLength(1);
    expect(await t.reload()).toMatchObject({ status: 'filled', network: 'mainnet' });
  });

  it('is never sent to the other market when its own has no adapter: nothing is asked, nothing is sent, the order waits', async () => {
    const t = await scene({ network: 'mainnet' });
    // This deployment has only the testnet's exchange.
    const testnet = createFakeExchange({ USDT: '100', BTC: '0' }, 'testnet');

    const result = await runOrders({
      ...t.dependencies,
      adapters: createExchangeAdapterRegistry([testnet.adapter]),
    });

    expect(result.bots).toBe(0);
    expect(testnet.placements).toHaveLength(0);
    expect(testnet.seen).toHaveLength(0);
    expect(t.exchange.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'pending', attempts: 0 });
  });

  it('is never sent to the real market when only the real market has an adapter, and the order is of the testnet', async () => {
    const t = await scene({ network: 'testnet' });
    const real = createFakeExchange({ USDT: '100', BTC: '0' }, 'mainnet');

    await runOrders({
      ...t.dependencies,
      adapters: createExchangeAdapterRegistry([real.adapter]),
    });

    expect(real.placements).toHaveLength(0);
    expect(real.seen).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'pending', attempts: 0 });
  });

  it('serves the bots of each market with the adapter of that market when both are there', async () => {
    const testnetScene = await scene({ network: 'testnet' });
    const mainnetScene = await scene({ network: 'mainnet' });
    const both = createExchangeAdapterRegistry([
      testnetScene.exchange.adapter,
      mainnetScene.exchange.adapter,
    ]);

    // The real exchange is open on this site: both markets are served in the same tick.
    await runOrders({
      ...testnetScene.dependencies,
      adapters: both,
      realMoney: OPEN_REAL_MONEY,
    });

    expect(testnetScene.exchange.placements).toHaveLength(1);
    expect(mainnetScene.exchange.placements).toHaveLength(1);
    expect(testnetScene.exchange.placements[0]?.clientOrderId).toBe(
      testnetScene.order.clientOrderId,
    );
    expect(mainnetScene.exchange.placements[0]?.clientOrderId).toBe(
      mainnetScene.order.clientOrderId,
    );
  });

  it('is skipped as "the account changed" when the bot is on another network than the order was made for - the filter that holds the bot names the network', async () => {
    const t = await scene({ network: 'testnet' });
    // The real market's adapter exists, and the bot is on the real market now (a number the order was never made for).
    const real = createFakeExchange({ USDT: '100', BTC: '0' }, 'mainnet');
    await ConnectionModel.updateOne({ _id: t.bot._id }, { $set: { 'account.network': 'mainnet' } });

    await runOrders({
      ...t.dependencies,
      adapters: createExchangeAdapterRegistry([t.exchange.adapter, real.adapter]),
    });

    expect(t.exchange.placements).toHaveLength(0);
    expect(real.placements).toHaveLength(0);
    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'account_changed' });
  });

  it('writes the network of the bot on every order the fan-out makes', async () => {
    const real = await scene({ network: 'mainnet' });
    const play = await scene({ network: 'testnet' });

    expect((await OrderModel.findById(real.order._id).lean())?.network).toBe('mainnet');
    expect((await OrderModel.findById(play.order._id).lean())?.network).toBe('testnet');
  });
});

describe('when an order may be sent to the real market', () => {
  it('is any person’s while the site has it open: the order of an ordinary account with two-factor on is sent', async () => {
    const t = await scene({ network: 'mainnet' });

    await runOrders({ ...t.dependencies, realMoney: OPEN_REAL_MONEY });

    expect(await t.reload()).toMatchObject({ status: 'filled', network: 'mainnet' });
    expect(t.exchange.placements).toHaveLength(1);
  });

  it('is nobody’s while the switch is off (the kill switch): nothing new goes out, with its reason, and the exchange is never asked', async () => {
    const t = await scene({ network: 'mainnet' });

    await runOrders({ ...t.dependencies, realMoney: NO_REAL_MONEY });

    expect(await t.reload()).toMatchObject({
      status: 'skipped',
      skipReason: 'real_money_not_allowed',
    });
    expect(t.exchange.placements).toHaveLength(0);
    expect(t.exchange.seen).toHaveLength(0);
  });

  it('is nobody’s while the owner has two-factor off: connected with it on, turned off since, the order is skipped with its own reason and the exchange is never asked', async () => {
    const t = await scene({ network: 'mainnet' });
    await UserModel.updateOne({ _id: t.user._id }, { $set: { twoFactorEnabled: false } });

    await runOrders({ ...t.dependencies, realMoney: OPEN_REAL_MONEY });

    expect(await t.reload()).toMatchObject({ status: 'skipped', skipReason: 'two_factor_off' });
    expect(t.exchange.placements).toHaveLength(0);
    expect(t.exchange.seen).toHaveLength(0);
  });

  it('does not stop an order that was ALREADY sent from being asked about when the switch goes off or two-factor goes: only the exchange’s answer moves a submitted order', async () => {
    const t = await scene({ network: 'mainnet' });
    // The order is placed, and the reply never arrives: it stays submitted, and the exchange has it.
    t.exchange.script.push({ type: 'reply_lost' });
    await t.run();
    expect(await t.reload()).toMatchObject({ status: 'submitted' });
    expect(t.exchange.fills).toHaveLength(1);

    // The kill switch is pulled, and the owner turns two-factor off. (The lost reply made the market wait: its check passes after the first wait.)
    await UserModel.updateOne({ _id: t.user._id }, { $set: { twoFactorEnabled: false } });
    advance(OUTAGE_RETRY_DELAYS_MS[0]!);
    await t.outage();
    await runOrders({ ...t.dependencies, realMoney: NO_REAL_MONEY });

    expect(await t.reload()).toMatchObject({ status: 'filled', network: 'mainnet' });
    // Asked about, never sent again.
    expect(t.exchange.placements).toHaveLength(1);
  });

  it('does not touch the testnet: its orders are sent with the switch off and with two-factor off', async () => {
    const t = await scene({ network: 'testnet' });
    await UserModel.updateOne({ _id: t.user._id }, { $set: { twoFactorEnabled: false } });

    await runOrders({ ...t.dependencies, realMoney: NO_REAL_MONEY });

    expect(await t.reload()).toMatchObject({ status: 'filled', network: 'testnet' });
  });
});

describe('the exchange refusing a key', () => {
  it('marks the bot unusable only for the account the order was made for: an order of the other market leaves it alone', async () => {
    const t = await scene({ network: 'mainnet' });
    const order = (await OrderModel.findById(t.order._id).lean())!;
    const context = {
      adapter: t.exchange.adapter,
      credentials: TEST_CREDENTIALS,
      logger,
      audit,
      realMoney: NO_REAL_MONEY,
      now,
      market: createMarketReporter({
        market: { exchange: 'binance', network: 'mainnet' },
        logger,
        now,
      }),
      lockMsLeft: () => 60_000,
      notifyKeyRejected: NO_KEY_NOTICE,
    };
    const refusal = new ExchangeOrderError('invalid_credentials', false);

    // The same order, as if it were of the testnet: the bot is on the real market, so it is not the account that was refused.
    await handleRefusal({ ...order, network: 'testnet' }, refusal, context);
    expect((await t.reloadBot())?.account.isUsable).toBe(true);

    // Its own network marks it.
    await handleRefusal(order, refusal, context);
    expect((await t.reloadBot())?.account.isUsable).toBe(false);
  });
});
