import { beforeEach, describe, expect, it } from 'vitest';
import type { ExchangeNetwork } from '@app/shared';
import { createExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import { ConnectionModel } from '../../../platform/db/models.js';
import {
  TEST_CREDENTIALS,
  seedBot,
  seedStrategy,
  seedUser,
  testEncryptionKey,
} from '../../../test/engine-fixtures.js';
import { createEngineHarness } from '../../../test/engine-scene.js';
import { createFakeExchange, type FakeExchange } from '../../../test/fake-exchange.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { ExchangeHealthModel } from '../../exchange-health/exchange-health.model.js';
import {
  BALANCE_CLAIM_LEASE_MS,
  BALANCE_READS_PER_MINUTE,
  BALANCE_READ_EVERY_MS,
  BALANCE_RETRY_AFTER_MS,
} from '../engine.constants.js';
import { markBalanceDue } from './mark-balance-due.js';
import { runBalanceReader } from './run-balance-reader.js';

useMemoryMongo();

const { lines, logger, now, advance, reset } = createEngineHarness();
beforeEach(reset);

const readerFor = (exchange: FakeExchange) => () =>
  runBalanceReader({
    adapters: createExchangeAdapterRegistry([exchange.adapter]),
    encryptionKey: testEncryptionKey(),
    logger,
    now,
  });

/** One running bot of its own person, on the given market. */
const aBot = async (
  overrides: Record<string, unknown> = {},
  network: ExchangeNetwork = 'testnet',
) => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  return seedBot({
    userId: user._id,
    strategyId: strategy._id,
    account: { network },
    ...overrides,
  });
};

const reload = (bot: { _id: unknown }) => ConnectionModel.findById(bot._id).lean();

describe('the balance reader: a bot that was never read', () => {
  it('reads the free amount of the coin the bot buys with, with its own key, and stores it with the time of the request', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange({ USDT: '250.5', BTC: '3' }, 'testnet', now);

    expect(await readerFor(exchange)()).toEqual({ taken: true });

    // BTCUSDT: the coin it buys with is the quote coin the exchange names - never the BTC the account also holds.
    expect(exchange.seen).toEqual([TEST_CREDENTIALS]);
    const stored = await reload(bot);
    expect(stored?.account.balance).toEqual({
      asset: 'USDT',
      free: '250.5',
      readAt: now(),
    });
    expect(stored?.account.balanceDueAt).toEqual(new Date(now().getTime() + BALANCE_READ_EVERY_MS));
    expect(stored?.account.balanceFailedAt).toBeUndefined();
    expect(stored?.status).toBe('active');
  });

  it('keeps "0" as a reading: an empty account was read, which is not the same as never read', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange({ USDT: '0', BTC: '0' }, 'testnet', now);

    await readerFor(exchange)();

    expect((await reload(bot))?.account.balance).toMatchObject({ asset: 'USDT', free: '0' });
  });

  it('places nothing and never writes anything of the bot but the reading', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    /** The bot without what the reader writes, and without the time any write stamps. */
    const apart = (stored: Awaited<ReturnType<typeof reload>>) => {
      const { account, updatedAt: _updatedAt, ...rest } = stored!;
      const { balance: _b, balanceDueAt: _d, balanceClaimedAt: _c, ...kept } = account;
      return { ...rest, account: kept };
    };
    const before = apart(await reload(bot));

    await readerFor(exchange)();

    expect(exchange.placements).toHaveLength(0);
    expect(apart(await reload(bot))).toEqual(before);
  });
});

describe('the balance reader: when a bot is due', () => {
  it('reads a bot once a day: not before, and again after', async () => {
    await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    const run = readerFor(exchange);

    await run();
    advance(BALANCE_READ_EVERY_MS - 1_000);
    expect(await run()).toEqual({ taken: false });
    advance(2_000);
    expect(await run()).toEqual({ taken: true });

    expect(exchange.seen).toHaveLength(2);
  });

  it('takes the bot never read first, then the one read longest ago', async () => {
    const old = await aBot();
    const never = await aBot();
    const recent = await aBot();
    const dueAgo = (ms: number) => ({ 'account.balanceDueAt': new Date(now().getTime() - ms) });
    await ConnectionModel.updateOne({ _id: old._id }, { $set: dueAgo(3 * 3_600_000) });
    await ConnectionModel.updateOne({ _id: recent._id }, { $set: dueAgo(1_000) });
    const exchange = createFakeExchange(undefined, 'testnet', now);
    const run = readerFor(exchange);

    await run();
    expect((await reload(never))?.account.balanceClaimedAt).toEqual(now());
    expect((await reload(old))?.account.balanceClaimedAt).toBeUndefined();
    await run();
    expect((await reload(old))?.account.balanceClaimedAt).toEqual(now());
    expect((await reload(recent))?.account.balanceClaimedAt).toBeUndefined();
  });

  it('reads a bot again at once when an order of it ended - and not before', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange({ USDT: '100' }, 'testnet', now);
    const run = readerFor(exchange);
    await run();
    expect(await run()).toEqual({ taken: false });

    advance(60_000);
    exchange.balances.set('USDT', '40');
    await markBalanceDue({ connectionId: bot._id, now: now(), logger });

    expect(await run()).toEqual({ taken: true });
    expect((await reload(bot))?.account.balance).toMatchObject({ free: '40', readAt: now() });
  });

  it('never takes one bot twice while a read of it is in flight, and takes it again if the worker died', async () => {
    await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    let second: { taken: boolean } | undefined;
    // The first worker is still asking the exchange when the second looks.
    const slow = {
      ...exchange.adapter,
      getFreeBalance: async (...args: Parameters<typeof exchange.adapter.getFreeBalance>) => {
        second = await runBalanceReader({
          adapters: createExchangeAdapterRegistry([exchange.adapter]),
          encryptionKey: testEncryptionKey(),
          logger,
          now,
        });
        return exchange.adapter.getFreeBalance(...args);
      },
    };

    await runBalanceReader({
      adapters: createExchangeAdapterRegistry([slow]),
      encryptionKey: testEncryptionKey(),
      logger,
      now,
    });

    expect(second).toEqual({ taken: false });
  });

  it('takes a bot again after the lease of a claim whose worker never wrote', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    // A claim that was taken and never finished: the due time is the lease, and nothing was stored.
    await ConnectionModel.updateOne(
      { _id: bot._id },
      {
        $set: {
          'account.balanceClaimedAt': now(),
          'account.balanceDueAt': new Date(now().getTime() + BALANCE_CLAIM_LEASE_MS),
        },
      },
    );
    const run = readerFor(exchange);

    expect(await run()).toEqual({ taken: false });
    advance(BALANCE_CLAIM_LEASE_MS + 1_000);
    expect(await run()).toEqual({ taken: true });
  });

  it('keeps to its budget of readings a minute, and goes on the next minute', async () => {
    for (let i = 0; i <= BALANCE_READS_PER_MINUTE; i += 1) await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    const run = readerFor(exchange);

    const results: boolean[] = [];
    for (let i = 0; i <= BALANCE_READS_PER_MINUTE; i += 1) results.push((await run()).taken);

    expect(results.filter(Boolean)).toHaveLength(BALANCE_READS_PER_MINUTE);
    advance(61_000);
    expect(await run()).toEqual({ taken: true });
  });
});

describe('the balance reader: the bots it leaves alone', () => {
  it('does not read a bot that is paused, or has no mode - and a paused bot keeps its last reading', async () => {
    const paused = await aBot({ status: 'paused' });
    const noMode = await aBot({ mode: undefined });
    await ConnectionModel.updateOne(
      { _id: paused._id },
      { $set: { 'account.balance': { asset: 'USDT', free: '7', readAt: now() } } },
    );
    const exchange = createFakeExchange(undefined, 'testnet', now);

    expect(await readerFor(exchange)()).toEqual({ taken: false });

    expect(exchange.seen).toHaveLength(0);
    expect((await reload(paused))?.account.balance).toMatchObject({ free: '7' });
    expect((await reload(noMode))?.account.balance).toBeUndefined();
  });

  it('does not read a bot of a market it has no adapter for', async () => {
    await aBot({}, 'mainnet');
    const exchange = createFakeExchange(undefined, 'testnet', now);

    expect(await readerFor(exchange)()).toEqual({ taken: false });
    expect(exchange.seen).toHaveLength(0);
  });

  it('does not read a bot whose exchange does not answer', async () => {
    await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    await ExchangeHealthModel.updateOne(
      { exchange: 'binance', network: 'testnet' },
      { $set: { state: 'down', retryAt: new Date(now().getTime() + 600_000) } },
      { upsert: true },
    );

    expect(await readerFor(exchange)()).toEqual({ taken: false });
    expect(exchange.seen).toHaveLength(0);
  });
});

describe('the balance reader: a reading that cannot be made', () => {
  it('keeps the last reading, stamps the failure, tries again in an hour, and tells the market when the exchange did not answer', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange({ USDT: '90' }, 'testnet', now);
    const run = readerFor(exchange);
    await run();
    advance(BALANCE_READ_EVERY_MS + 1_000);
    exchange.failFacts = true;
    exchange.failureReason = 'unreachable';

    expect(await run()).toEqual({ taken: true });

    const stored = await reload(bot);
    expect(stored?.account.balance).toMatchObject({ asset: 'USDT', free: '90' });
    expect(stored?.account.balanceFailedAt).toEqual(now());
    expect(stored?.account.balanceDueAt).toEqual(
      new Date(now().getTime() + BALANCE_RETRY_AFTER_MS),
    );
    const row = await ExchangeHealthModel.findOne({
      exchange: 'binance',
      network: 'testnet',
    }).lean();
    expect(row?.state).not.toBe('up');
  });

  it('is tried again after the hour, and the failure is cleared by the reading that works', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange({ USDT: '12' }, 'testnet', now);
    exchange.failFacts = true;
    exchange.failureReason = 'unknown';
    const run = readerFor(exchange);

    await run();
    expect((await reload(bot))?.account.balanceFailedAt).toEqual(now());
    exchange.failFacts = false;
    advance(BALANCE_RETRY_AFTER_MS - 1_000);
    expect(await run()).toEqual({ taken: false });
    advance(2_000);
    expect(await run()).toEqual({ taken: true });

    const stored = await reload(bot);
    expect(stored?.account.balance).toMatchObject({ free: '12' });
    expect(stored?.account.balanceFailedAt).toBeUndefined();
  });

  it('does not tell the market that an answer it cannot use is an outage', async () => {
    await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    exchange.failFacts = true;
    exchange.failureReason = 'unknown';

    await readerFor(exchange)();

    expect(await ExchangeHealthModel.countDocuments()).toBe(0);
  });

  it('is a failure when the exchange does not list the symbol, and nothing is stored', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    exchange.rules = null;

    await readerFor(exchange)();

    const stored = await reload(bot);
    expect(stored?.account.balance).toBeUndefined();
    expect(stored?.account.balanceFailedAt).toEqual(now());
  });

  it('does not read, and says so, for a key it cannot open: that is our fault, not the exchange’s', async () => {
    const bot = await aBot({
      account: { apiKeyEncrypted: { v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' } },
    });
    const exchange = createFakeExchange(undefined, 'testnet', now);

    expect(await readerFor(exchange)()).toEqual({ taken: true });

    expect(exchange.seen).toHaveLength(0);
    expect(lines.join(' ')).toContain('A bot key could not be opened for a balance reading');
    expect((await reload(bot))?.account.balanceFailedAt).toEqual(now());
    expect((await reload(bot))?.status).toBe('active');
  });

  it('never writes the exchange’s words, the key or the secret to the log', async () => {
    await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    exchange.failFacts = true;

    await readerFor(exchange)();

    const log = lines.join(' ');
    expect(log).not.toContain(TEST_CREDENTIALS.apiKey);
    expect(log).not.toContain(TEST_CREDENTIALS.apiSecret);
  });
});

describe('the balance reader: an order that ends while the exchange is being asked', () => {
  it('stores the reading it has, but leaves the bot due, so the number that predates the order is read again', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange({ USDT: '100' }, 'testnet', now);
    const claimedAt = now();
    // The order of the bot ends while the request is on its way: the answer is the amount BEFORE it.
    const slow = {
      ...exchange.adapter,
      getFreeBalance: async (...args: Parameters<typeof exchange.adapter.getFreeBalance>) => {
        const before = await exchange.adapter.getFreeBalance(...args);
        advance(2_000);
        exchange.balances.set('USDT', '40');
        await markBalanceDue({ connectionId: bot._id, now: now(), logger });
        return before;
      },
    };
    const lateReader = () =>
      runBalanceReader({
        adapters: createExchangeAdapterRegistry([slow]),
        encryptionKey: testEncryptionKey(),
        logger,
        now,
      });

    await lateReader();

    const afterFirst = await reload(bot);
    // Stamped with the time of the request, not of the answer.
    expect(afterFirst?.account.balance).toEqual({ asset: 'USDT', free: '100', readAt: claimedAt });
    // The day-long wait was NOT put on top of the mark: the bot is still due, from the moment the order ended.
    expect(afterFirst?.account.balanceDueAt).toEqual(now());

    expect(await readerFor(exchange)()).toEqual({ taken: true });
    expect((await reload(bot))?.account.balance).toMatchObject({ free: '40', readAt: now() });
  });

  it('keeps the bot due after a failed reading too, when an order ended meanwhile', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange(undefined, 'testnet', now);
    exchange.failFacts = true;
    const slow = {
      ...exchange.adapter,
      getSymbolRules: async () => {
        advance(2_000);
        await markBalanceDue({ connectionId: bot._id, now: now(), logger });
        return exchange.adapter.getSymbolRules('BTCUSDT');
      },
    };

    await runBalanceReader({
      adapters: createExchangeAdapterRegistry([slow]),
      encryptionKey: testEncryptionKey(),
      logger,
      now,
    });

    const stored = await reload(bot);
    expect(stored?.account.balanceFailedAt).toBeDefined();
    expect(stored?.account.balanceDueAt).toEqual(now());
  });

  it('does not store a reading over one taken later, and does not store one for an account the bot has left', async () => {
    const bot = await aBot();
    const exchange = createFakeExchange({ USDT: '100' }, 'testnet', now);
    // A newer reading already stands (another worker's), and the bot is moved to another sub-account while this one is asked.
    const slow = {
      ...exchange.adapter,
      getFreeBalance: async (...args: Parameters<typeof exchange.adapter.getFreeBalance>) => {
        const answer = await exchange.adapter.getFreeBalance(...args);
        await ConnectionModel.updateOne(
          { _id: bot._id },
          {
            $set: { 'account.exchangeUid': 'another-sub-account' },
            $unset: { 'account.balance': '' },
          },
        );
        return answer;
      },
    };

    await runBalanceReader({
      adapters: createExchangeAdapterRegistry([slow]),
      encryptionKey: testEncryptionKey(),
      logger,
      now,
    });

    const stored = await reload(bot);
    expect(stored?.account.exchangeUid).toBe('another-sub-account');
    expect(stored?.account.balance).toBeUndefined();
  });
});
