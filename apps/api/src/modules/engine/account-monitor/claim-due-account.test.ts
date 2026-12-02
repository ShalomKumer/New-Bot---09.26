import { describe, expect, it } from 'vitest';
import { ConnectionModel } from '../../../platform/db/models.js';
import { seedBot, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { T0 } from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import type { Market } from '../../exchange-health/exchange-health.js';
import { MONITOR_CHECKS_PER_MINUTE, MONITOR_CHECK_EVERY_MS } from '../engine.constants.js';
import { claimDueAccount } from './claim-due-account.js';

useMemoryMongo();

const TESTNET: Market = { exchange: 'binance', network: 'testnet' };
const MAINNET: Market = { exchange: 'binance', network: 'mainnet' };

const aBot = async (overrides: Record<string, unknown> = {}) => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  return seedBot({ userId: user._id, strategyId: strategy._id, ...overrides });
};

const lastChecked = async (bot: { _id: unknown }) =>
  (await ConnectionModel.findById(bot._id).lean())?.account.lastCheckedAt;

describe('claimDueAccount', () => {
  it('takes a bot that was never checked, stamps it, and says where its account is - and nothing of its key', async () => {
    const bot = await aBot();

    const due = await claimDueAccount({ markets: [TESTNET], now: T0 });

    expect(due).toEqual({
      connectionId: bot._id,
      exchange: 'binance',
      network: 'testnet',
      exchangeUid: bot.account.exchangeUid,
    });
    expect(await lastChecked(bot)).toEqual(T0);
  });

  it('takes nothing when no market answers', async () => {
    const bot = await aBot();

    expect(await claimDueAccount({ markets: [], now: T0 })).toBeNull();
    expect(await lastChecked(bot)).toBeUndefined();
  });

  it('takes only a bot of a market that was given', async () => {
    const bot = await aBot({ account: { network: 'mainnet' } });

    expect(await claimDueAccount({ markets: [TESTNET], now: T0 })).toBeNull();
    expect((await claimDueAccount({ markets: [MAINNET], now: T0 }))?.connectionId).toEqual(bot._id);
  });

  it('hands one bot to one of two workers that ask at once', async () => {
    await aBot();

    const taken = await Promise.all([
      claimDueAccount({ markets: [TESTNET], now: T0 }),
      claimDueAccount({ markets: [TESTNET], now: T0 }),
    ]);

    expect(taken.filter((due) => due !== null)).toHaveLength(1);
  });

  it('leaves a bot alone until a day after its check, and takes it then', async () => {
    const bot = await aBot();
    await ConnectionModel.updateOne({ _id: bot._id }, { 'account.lastCheckedAt': T0 });
    const justBefore = new Date(T0.getTime() + MONITOR_CHECK_EVERY_MS - 1);
    const justAfter = new Date(T0.getTime() + MONITOR_CHECK_EVERY_MS + 1);

    expect(await claimDueAccount({ markets: [TESTNET], now: justBefore })).toBeNull();
    expect((await claimDueAccount({ markets: [TESTNET], now: justAfter }))?.connectionId).toEqual(
      bot._id,
    );
  });

  it('takes the bot checked longest ago before one checked later, and a bot never checked before both', async () => {
    const older = await aBot();
    const newer = await aBot();
    const never = await aBot();
    const periodsAgo = (periods: number) =>
      new Date(T0.getTime() - periods * MONITOR_CHECK_EVERY_MS);
    await ConnectionModel.updateOne({ _id: older._id }, { 'account.lastCheckedAt': periodsAgo(5) });
    await ConnectionModel.updateOne({ _id: newer._id }, { 'account.lastCheckedAt': periodsAgo(2) });

    const order = [
      (await claimDueAccount({ markets: [TESTNET], now: T0 }))?.connectionId,
      (await claimDueAccount({ markets: [TESTNET], now: T0 }))?.connectionId,
      (await claimDueAccount({ markets: [TESTNET], now: T0 }))?.connectionId,
    ];

    expect(order).toEqual([never._id, older._id, newer._id]);
  });

  it.each([
    ['paused', { status: 'paused' }],
    ['disabled', { status: 'disabled' }],
    ['without a mode', { mode: undefined }],
  ])('never takes a bot that is %s', async (_name, overrides) => {
    await aBot(overrides);

    expect(await claimDueAccount({ markets: [TESTNET], now: T0 })).toBeNull();
  });

  it('takes no more bots in a minute than the budget allows', async () => {
    for (let i = 0; i < MONITOR_CHECKS_PER_MINUTE + 3; i += 1) await aBot();

    let taken = 0;
    for (let i = 0; i < MONITOR_CHECKS_PER_MINUTE + 3; i += 1) {
      if ((await claimDueAccount({ markets: [TESTNET], now: T0 })) !== null) taken += 1;
    }
    expect(taken).toBe(MONITOR_CHECKS_PER_MINUTE);

    const later = new Date(T0.getTime() + 61_000);
    expect((await claimDueAccount({ markets: [TESTNET], now: later }))?.connectionId).toBeDefined();
  });

  it('does not count a stamp ahead of the clock as a check of the last minute', async () => {
    // A clock that jumped forward and was set back leaves stamps in the future: they are no checks made just now.
    for (let i = 0; i < MONITOR_CHECKS_PER_MINUTE; i += 1) await aBot();
    await ConnectionModel.updateMany(
      {},
      { $set: { 'account.lastCheckedAt': new Date(T0.getTime() + 3_600_000) } },
    );
    const fresh = await aBot();

    expect((await claimDueAccount({ markets: [TESTNET], now: T0 }))?.connectionId).toEqual(
      fresh._id,
    );
  });
});
