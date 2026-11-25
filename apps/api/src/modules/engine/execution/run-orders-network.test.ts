import { beforeEach, describe, expect, it } from 'vitest';
import { createExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import { ConnectionModel, OrderModel } from '../../../platform/db/models.js';
import { createFakeExchange } from '../../../test/fake-exchange.js';
import { createEngineHarness } from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { runOrders } from './run-orders.js';

useMemoryMongo();

const { scene, reset } = createEngineHarness();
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

    await runOrders({ ...testnetScene.dependencies, adapters: both });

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
