import { describe, expect, it } from 'vitest';
import { ConnectionModel } from '../../../platform/db/models.js';
import { seedBot, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { BALANCE_READ_EVERY_MS, BALANCE_RETRY_AFTER_MS } from '../engine.constants.js';
import { storeFailure, storeReading } from './write-balance.js';

useMemoryMongo();

const T1 = new Date('2026-12-05T10:00:00.000Z');
const T2 = new Date('2026-12-05T10:05:00.000Z');
const T3 = new Date('2026-12-05T10:06:00.000Z');

const aBot = async () => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  return seedBot({ userId: user._id, strategyId: strategy._id });
};

/** A claim of a bot at `claimedAt`, as `claimDueBalance` makes it. */
const claimOf = (
  bot: Awaited<ReturnType<typeof aBot>>,
  claimedAt: Date,
  leaseUntil = new Date(claimedAt.getTime() + 300_000),
) => ({
  connectionId: bot._id,
  exchange: 'binance' as const,
  network: 'testnet' as const,
  exchangeUid: bot.account.exchangeUid,
  claimedAt,
  leaseUntil,
});

const reload = (bot: { _id: unknown }) => ConnectionModel.findById(bot._id).lean();

describe('storeReading', () => {
  it('never stores a reading over one that was taken later', async () => {
    const bot = await aBot();
    await storeReading(claimOf(bot, T2), { asset: 'USDT', free: '40' });

    // The slow answer of the earlier claim arrives last.
    await storeReading(claimOf(bot, T1), { asset: 'USDT', free: '100' });

    expect((await reload(bot))?.account.balance).toEqual({ asset: 'USDT', free: '40', readAt: T2 });
  });

  it('moves the due time on only while the lease it was taken under still stands', async () => {
    const bot = await aBot();
    const claim = claimOf(bot, T1);
    await ConnectionModel.updateOne(
      { _id: bot._id },
      { $set: { 'account.balanceDueAt': claim.leaseUntil } },
    );
    await storeReading(claim, { asset: 'USDT', free: '1' });
    expect((await reload(bot))?.account.balanceDueAt).toEqual(
      new Date(T1.getTime() + BALANCE_READ_EVERY_MS),
    );

    // An order ended meanwhile: the lease was moved to "now", so the reading leaves the bot due.
    const second = claimOf(bot, T2);
    await ConnectionModel.updateOne(
      { _id: bot._id },
      { $set: { 'account.balanceDueAt': second.leaseUntil } },
    );
    await ConnectionModel.updateOne({ _id: bot._id }, { $set: { 'account.balanceDueAt': T3 } });
    await storeReading(second, { asset: 'USDT', free: '2' });
    expect((await reload(bot))?.account.balanceDueAt).toEqual(T3);
  });

  it('writes nothing for a bot that was moved to another sub-account', async () => {
    const bot = await aBot();
    await ConnectionModel.updateOne(
      { _id: bot._id },
      { $set: { 'account.exchangeUid': 'another-sub-account' } },
    );

    await storeReading(claimOf(bot, T1), { asset: 'USDT', free: '1' });

    expect((await reload(bot))?.account.balance).toBeUndefined();
  });

  it('clears the mark of a failed try when a reading is stored', async () => {
    const bot = await aBot();
    await ConnectionModel.updateOne({ _id: bot._id }, { $set: { 'account.balanceFailedAt': T1 } });

    await storeReading(claimOf(bot, T2), { asset: 'USDT', free: '1' });

    expect((await reload(bot))?.account.balanceFailedAt).toBeUndefined();
  });
});

describe('storeFailure', () => {
  it('stamps the failure and waits an hour, while its claim is the latest', async () => {
    const bot = await aBot();
    const claim = claimOf(bot, T1);
    await ConnectionModel.updateOne(
      { _id: bot._id },
      { $set: { 'account.balanceClaimedAt': T1, 'account.balanceDueAt': claim.leaseUntil } },
    );

    await storeFailure(claim, T2);

    const stored = await reload(bot);
    expect(stored?.account.balanceFailedAt).toEqual(T2);
    expect(stored?.account.balanceDueAt).toEqual(new Date(T2.getTime() + BALANCE_RETRY_AFTER_MS));
  });

  it('does not stamp a failure that arrives after a newer claim has begun - it must not call the newer reading old', async () => {
    const bot = await aBot();
    // The newer claim (T2) has begun and stored its reading; the older claim's failure (T1) arrives last.
    await ConnectionModel.updateOne({ _id: bot._id }, { $set: { 'account.balanceClaimedAt': T2 } });
    await storeReading(claimOf(bot, T2), { asset: 'USDT', free: '5' });

    await storeFailure(claimOf(bot, T1), T3);

    const stored = await reload(bot);
    expect(stored?.account.balanceFailedAt).toBeUndefined();
    expect(stored?.account.balance).toMatchObject({ free: '5', readAt: T2 });
  });
});
