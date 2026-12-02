import { beforeEach, describe, expect, it } from 'vitest';
import type { ExchangeNetwork } from '@app/shared';
import {
  ExchangeAdapterError,
  createExchangeAdapterRegistry,
  type ExchangeKeyInfo,
} from '../../../exchanges/adapter.js';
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
  MONITOR_CHECKS_PER_MINUTE,
  MONITOR_CHECK_EVERY_MS,
  MONITOR_TICK_MS,
} from '../engine.constants.js';
import { runAccountMonitor } from './run-account-monitor.js';

useMemoryMongo();

const { audits, keyNotices, lines, logger, audit, now, advance, notifyKeyRejected, reset } =
  createEngineHarness();
beforeEach(reset);

const monitorFor = (exchange: FakeExchange) => () =>
  runAccountMonitor({
    adapters: createExchangeAdapterRegistry([exchange.adapter]),
    encryptionKey: testEncryptionKey(),
    logger,
    audit,
    now,
    notifyKeyRejected,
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

/** A fake exchange whose ordinary answer names the bot's own account, as a key that still works does. */
const exchangeFor = (
  bot: Awaited<ReturnType<typeof aBot>>,
  network: ExchangeNetwork = 'testnet',
): FakeExchange => {
  const exchange = createFakeExchange(undefined, network);
  exchange.keyInfo = {
    accountId: bot.account.exchangeUid,
    canTrade: true,
    canWithdraw: false,
    ...(network === 'mainnet' ? { keyScope: 'verified' as const } : {}),
  };
  return exchange;
};

const reload = (bot: { _id: unknown }) => ConnectionModel.findById(bot._id).lean();

describe('the account monitor: a key that still works', () => {
  it('asks about a running bot with its own key, and leaves a good one alone', async () => {
    const bot = await aBot();
    const exchange = exchangeFor(bot);

    expect(await monitorFor(exchange)()).toEqual({ checked: true });

    expect(exchange.keyChecks).toEqual([TEST_CREDENTIALS]);
    const stored = await reload(bot);
    expect(stored).toMatchObject({ status: 'active' });
    expect(stored?.account.isUsable).toBe(true);
    expect(stored?.account.lastCheckedAt).toEqual(now());
    expect(stored?.pauseReason).toBeUndefined();
    expect(keyNotices).toEqual([]);
    expect(audits).toEqual([]);
  });

  it('asks about a bot once a day: not before, and again after', async () => {
    const bot = await aBot();
    const exchange = exchangeFor(bot);
    const run = monitorFor(exchange);

    await run();
    advance(MONITOR_CHECK_EVERY_MS - 1_000);
    expect(await run()).toEqual({ checked: false });
    advance(2_000);
    expect(await run()).toEqual({ checked: true });

    expect(exchange.keyChecks).toHaveLength(2);
  });

  it('asks about a bot never checked first, then the one checked longest ago', async () => {
    const old = await aBot();
    const never = await aBot();
    const recent = await aBot();
    const checkedAgo = (periods: number) => ({
      $set: {
        'account.lastCheckedAt': new Date(now().getTime() - periods * MONITOR_CHECK_EVERY_MS),
      },
    });
    await ConnectionModel.updateOne({ _id: old._id }, checkedAgo(3));
    await ConnectionModel.updateOne({ _id: recent._id }, checkedAgo(2));
    const run = monitorFor(exchangeFor(old));
    const checkedAt = async (bot: { _id: unknown }) =>
      (await reload(bot))?.account.lastCheckedAt?.getTime();
    const oldAt = await checkedAt(old);
    const recentAt = await checkedAt(recent);

    await run();
    expect(await checkedAt(never)).toBe(now().getTime());
    expect(await checkedAt(old)).toBe(oldAt);
    expect(await checkedAt(recent)).toBe(recentAt);

    await run();
    expect(await checkedAt(old)).toBe(now().getTime());
    expect(await checkedAt(recent)).toBe(recentAt);

    await run();
    expect(await checkedAt(recent)).toBe(now().getTime());
  });
});

describe('the account monitor: a key the exchange refuses', () => {
  it('stops the bot for its key when the exchange rejects it: paused, the reason, the account unusable, on the record, the owner told', async () => {
    const bot = await aBot();
    const exchange = exchangeFor(bot);
    exchange.keyScript = [new ExchangeAdapterError('invalid_credentials')];

    await monitorFor(exchange)();

    const stored = await reload(bot);
    expect(stored).toMatchObject({ status: 'paused', pauseReason: 'key_rejected' });
    expect(stored?.account.isUsable).toBe(false);
    expect(keyNotices).toEqual([bot._id.toString()]);
    expect(audits).toEqual([
      {
        action: 'connection.key_rejected',
        outcome: 'failure',
        targetType: 'connection',
        targetId: bot._id.toString(),
        metadata: { source: 'monitor', reason: 'invalid_credentials', paused: true },
      },
    ]);
  });

  it.each([
    ['a key that can withdraw', { canWithdraw: true }, 'withdrawal_permission'],
    ['a key that cannot trade', { canTrade: false }, 'cannot_trade'],
    ['a key that now names another account', { accountId: 'someone-else' }, 'other_account'],
  ] as const)('stops the bot for %s', async (_name, answer, reason) => {
    const bot = await aBot();
    const exchange = exchangeFor(bot);
    exchange.keyInfo = { ...exchange.keyInfo, ...answer };

    await monitorFor(exchange)();

    expect(await reload(bot)).toMatchObject({ status: 'paused', pauseReason: 'key_rejected' });
    expect(audits[0]?.metadata).toMatchObject({ reason, paused: true });
    expect(keyNotices).toEqual([bot._id.toString()]);
  });

  it.each([
    ['too_broad', 'key_too_broad'],
    ['not_ip_restricted', 'key_not_ip_restricted'],
  ] as const)('stops a bot of the real market whose key is now %s', async (keyScope, reason) => {
    const bot = await aBot({}, 'mainnet');
    const exchange = exchangeFor(bot, 'mainnet');
    exchange.keyInfo = { ...exchange.keyInfo, keyScope };

    await monitorFor(exchange)();

    expect(await reload(bot)).toMatchObject({ status: 'paused', pauseReason: 'key_rejected' });
    expect(audits[0]?.metadata).toMatchObject({ reason, paused: true });
  });

  it('keeps nothing of the key, the secret or the exchange’s text in the log, the record or the notice', async () => {
    const bot = await aBot();
    const exchange = exchangeFor(bot);
    exchange.keyScript = [
      new ExchangeAdapterError(
        'invalid_credentials',
        `bad key ${TEST_CREDENTIALS.apiKey} secret ${TEST_CREDENTIALS.apiSecret}`,
      ),
    ];

    await monitorFor(exchange)();

    const everything = JSON.stringify([audits, lines, keyNotices]);
    expect(everything).not.toContain(TEST_CREDENTIALS.apiKey);
    expect(everything).not.toContain(TEST_CREDENTIALS.apiSecret);
    expect(everything).not.toContain('bad key');
  });
});

describe('the account monitor: an answer that is not a refusal', () => {
  it.each([
    ['an exchange failure it cannot name', new ExchangeAdapterError('unknown')],
    ['a plain error', new Error('socket hang up')],
  ])('never stops a bot for %s, and asks again the next day', async (_name, error) => {
    const bot = await aBot();
    const exchange = exchangeFor(bot);
    exchange.keyScript = [error];

    expect(await monitorFor(exchange)()).toEqual({ checked: true });

    expect(await reload(bot)).toMatchObject({ status: 'active' });
    expect((await reload(bot))?.account.isUsable).toBe(true);
    expect(keyNotices).toEqual([]);
    expect(audits).toEqual([]);
  });

  it.each([
    ['a withdrawal flag that is not a yes or a no', { canWithdraw: undefined }],
    ['a trading flag that is not a yes or a no', { canTrade: undefined }],
    ['no usable account id', { accountId: '' }],
  ] as const)('never stops a bot for %s', async (_name, answer) => {
    const bot = await aBot();
    const exchange = exchangeFor(bot);
    exchange.keyInfo = { ...exchange.keyInfo, ...answer } as ExchangeKeyInfo;

    await monitorFor(exchange)();

    expect(await reload(bot)).toMatchObject({ status: 'active' });
    expect(keyNotices).toEqual([]);
    expect(audits).toEqual([]);
  });

  it('never stops a bot of the real market for a key whose scope was not read', async () => {
    const bot = await aBot({}, 'mainnet');
    const exchange = exchangeFor(bot, 'mainnet');
    // The answer of a key whose scope the adapter could not read: no `keyScope` at all.
    exchange.keyInfo = { accountId: bot.account.exchangeUid, canTrade: true, canWithdraw: false };

    await monitorFor(exchange)();

    expect(await reload(bot)).toMatchObject({ status: 'active' });
    expect(keyNotices).toEqual([]);
  });

  it('tells an exchange that does not answer to its market, keeps the bot as it is, and then leaves the market alone until it answers', async () => {
    const bot = await aBot();
    const exchange = exchangeFor(bot);
    exchange.keyScript = [new ExchangeAdapterError('unreachable', undefined, 120_000)];
    const run = monitorFor(exchange);

    await run();

    expect(await reload(bot)).toMatchObject({ status: 'active' });
    expect(keyNotices).toEqual([]);
    const row = await ExchangeHealthModel.findOne({
      exchange: 'binance',
      network: 'testnet',
    }).lean();
    expect(row?.state).not.toBe('up');
    // The bot is due again, but its market does not answer: nothing is asked of it, whatever the bot's turn.
    advance(MONITOR_CHECK_EVERY_MS + 1_000);
    expect(await run()).toEqual({ checked: false });
    expect(exchange.keyChecks).toHaveLength(1);
  });

  it('does not stop a bot for a key it cannot open: that is our fault, not the exchange’s', async () => {
    const bot = await aBot({
      account: { apiKeyEncrypted: { v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' } },
    });
    const exchange = exchangeFor(bot);

    await monitorFor(exchange)();

    expect(exchange.keyChecks).toEqual([]);
    expect(await reload(bot)).toMatchObject({ status: 'active' });
    expect(keyNotices).toEqual([]);
    expect(lines.join(' ')).toContain('A bot key could not be opened for its check');
  });
});

describe('the account monitor: only what is running, on a market that is switched on', () => {
  it.each([
    ['paused', { status: 'paused' }],
    ['disabled', { status: 'disabled' }],
    ['without a mode', { mode: undefined }],
  ])('does not ask about a bot that is %s', async (_name, overrides) => {
    const bot = await aBot(overrides);
    const exchange = exchangeFor(bot);

    expect(await monitorFor(exchange)()).toEqual({ checked: false });
    expect(exchange.keyChecks).toEqual([]);
  });

  it('asks about automatic and manual bots alike', async () => {
    const auto = await aBot({ mode: 'auto' });
    await aBot({ mode: 'manual' });
    const exchange = exchangeFor(auto);
    const run = monitorFor(exchange);

    await run();
    await run();

    expect(exchange.keyChecks).toHaveLength(2);
  });

  it('does not ask about a bot of a market this server has no adapter for', async () => {
    const bot = await aBot({}, 'mainnet');
    const exchange = exchangeFor(bot, 'testnet');

    expect(await monitorFor(exchange)()).toEqual({ checked: false });
    expect(exchange.keyChecks).toEqual([]);
  });
});

describe('the account monitor: its budget', () => {
  it('asks about no more bots in a minute than its budget, and goes on when the minute has passed', async () => {
    const strategy = await seedStrategy();
    const bots = [];
    for (let i = 0; i < MONITOR_CHECKS_PER_MINUTE + 5; i += 1) {
      const user = await seedUser();
      bots.push(await seedBot({ userId: user._id, strategyId: strategy._id }));
    }
    const exchange = createFakeExchange();
    exchange.keyInfo = { accountId: 'x', canTrade: true, canWithdraw: false };
    const run = monitorFor(exchange);

    let checked = 0;
    for (let i = 0; i < MONITOR_CHECKS_PER_MINUTE + 5; i += 1) {
      if ((await run()).checked) checked += 1;
    }
    expect(checked).toBe(MONITOR_CHECKS_PER_MINUTE);

    advance(61_000);
    for (let i = 0; i < 10; i += 1) {
      if ((await run()).checked) checked += 1;
    }
    expect(checked).toBe(MONITOR_CHECKS_PER_MINUTE + 5);
  });

  it('keeps a loop that ticks every MONITOR_TICK_MS inside the budget by itself', () => {
    expect(60_000 / MONITOR_TICK_MS).toBeLessThanOrEqual(MONITOR_CHECKS_PER_MINUTE);
  });
});

describe('the account monitor: a key that changed while the exchange was being asked', () => {
  /** An exchange that, in the middle of the question, lets the owner do `change` to the bot and then refuses the key it was asked about. */
  const refusingWhile = (
    bot: Awaited<ReturnType<typeof aBot>>,
    change: () => Promise<unknown>,
  ): FakeExchange => {
    const exchange = exchangeFor(bot);
    const adapter = exchange.adapter;
    (exchange as { adapter: typeof adapter }).adapter = {
      ...adapter,
      verifyApiKey: async () => {
        await change();
        throw new ExchangeAdapterError('invalid_credentials');
      },
    };
    return exchange;
  };

  it('does not stop a bot whose key was replaced meanwhile, for the refusal of the old one', async () => {
    const bot = await aBot();
    const exchange = refusingWhile(bot, () =>
      ConnectionModel.updateOne(
        { _id: bot._id },
        { $set: { 'account.apiKeyEncrypted.iv': 'bmV3' } },
      ),
    );

    await monitorFor(exchange)();

    expect(await reload(bot)).toMatchObject({ status: 'active' });
    expect((await reload(bot))?.account.isUsable).toBe(true);
    expect(keyNotices).toEqual([]);
    expect(audits).toEqual([]);
  });

  it('does not stop a bot that moved to another account meanwhile', async () => {
    const bot = await aBot();
    const exchange = refusingWhile(bot, () =>
      ConnectionModel.updateOne({ _id: bot._id }, { $set: { 'account.exchangeUid': 'moved-on' } }),
    );

    await monitorFor(exchange)();

    expect(await reload(bot)).toMatchObject({ status: 'active' });
    expect(keyNotices).toEqual([]);
  });

  it('only marks the account of a bot its owner paused meanwhile: it stays paused with no reason of ours, and nobody is told', async () => {
    const bot = await aBot();
    const exchange = refusingWhile(bot, () =>
      ConnectionModel.updateOne({ _id: bot._id }, { $set: { status: 'paused' } }),
    );

    await monitorFor(exchange)();

    const stored = await reload(bot);
    expect(stored?.status).toBe('paused');
    expect(stored?.pauseReason).toBeUndefined();
    expect(stored?.account.isUsable).toBe(false);
    expect(keyNotices).toEqual([]);
    expect(audits[0]?.metadata).toMatchObject({ paused: false });
  });
});
