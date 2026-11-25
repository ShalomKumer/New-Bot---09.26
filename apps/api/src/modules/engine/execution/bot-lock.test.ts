import { describe, expect, it } from 'vitest';
import { ConnectionModel } from '../../../platform/db/models.js';
import { seedBot, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { isLocked } from '../../connections/connection.helpers.js';
import { BOT_LOCK_MS } from '../engine.constants.js';
import { acquireBotLock, diagnoseBlockedBot, releaseBotLock } from './bot-lock.js';

useMemoryMongo();

const setup = async () => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  const bot = await seedBot({ userId: user._id, strategyId: strategy._id });
  const account = {
    exchange: bot.account.exchange,
    network: bot.account.network,
    exchangeUid: bot.account.exchangeUid,
  };
  return { bot, account };
};

const lockOf = async (id: unknown) =>
  (await ConnectionModel.findById(id).select('signalLockUntil').lean())?.signalLockUntil;

describe('acquireBotLock', () => {
  it('takes a free bot for the lock time, by the database clock, and the bot reads as locked to the rest of the site', async () => {
    const { bot, account } = await setup();
    const before = Date.now();

    const lock = await acquireBotLock({ connectionId: bot._id, account, requireActive: true });

    expect(lock).not.toBeNull();
    const until = (await lockOf(bot._id))!;
    expect(until.getTime()).toBeGreaterThan(before + BOT_LOCK_MS - 5_000);
    expect(until.getTime()).toBeLessThan(Date.now() + BOT_LOCK_MS + 5_000);
    expect(lock?.until).toEqual(until);
    // Moving the bot to another account is refused while this is in the future (`switch-account.ts` reads it this way).
    expect(isLocked(until, new Date())).toBe(true);
  });

  it('gives a held bot to nobody else, and to exactly one of two workers that ask at the same moment', async () => {
    const { bot, account } = await setup();

    const both = await Promise.all([
      acquireBotLock({ connectionId: bot._id, account, requireActive: true }),
      acquireBotLock({ connectionId: bot._id, account, requireActive: true }),
    ]);

    expect(both.filter((lock) => lock !== null)).toHaveLength(1);
    expect(
      await acquireBotLock({ connectionId: bot._id, account, requireActive: true }),
    ).toBeNull();
  });

  it('takes a bot whose lock has lapsed (a worker that died cannot hold it forever)', async () => {
    const { bot, account } = await setup();
    await ConnectionModel.updateOne(
      { _id: bot._id },
      { signalLockUntil: new Date(Date.now() - 1_000) },
    );

    expect(
      await acquireBotLock({ connectionId: bot._id, account, requireActive: true }),
    ).not.toBeNull();
  });

  it('takes a bot with a lock that is null as well as one with none', async () => {
    const { bot, account } = await setup();
    await ConnectionModel.collection.updateOne(
      { _id: bot._id },
      { $set: { signalLockUntil: null } },
    );

    expect(
      await acquireBotLock({ connectionId: bot._id, account, requireActive: true }),
    ).not.toBeNull();
  });

  it('refuses a bot that moved to another sub-account, so nothing is sent to the account the owner left', async () => {
    const { bot } = await setup();

    const lock = await acquireBotLock({
      connectionId: bot._id,
      account: {
        exchange: 'binance',
        network: 'testnet',
        exchangeUid: 'an-account-it-was-never-on',
      },
      requireActive: false,
    });

    expect(lock).toBeNull();
    expect(await lockOf(bot._id)).toBeUndefined();
  });

  describe('a bot that is not on', () => {
    it.each([
      ['paused', { status: 'paused' }],
      ['disabled', { status: 'disabled' }],
      ['on an account the exchange rejected', { 'account.isUsable': false }],
    ])('is refused for an order that was never sent when it is %s', async (_name, change) => {
      const { bot, account } = await setup();
      await ConnectionModel.updateOne({ _id: bot._id }, change);

      expect(
        await acquireBotLock({ connectionId: bot._id, account, requireActive: true }),
      ).toBeNull();
    });

    it('is still taken for an order that was sent, so the exchange can be asked what became of it', async () => {
      const { bot, account } = await setup();
      await ConnectionModel.updateOne(
        { _id: bot._id },
        { status: 'paused', 'account.isUsable': false },
      );

      expect(
        await acquireBotLock({ connectionId: bot._id, account, requireActive: false }),
      ).not.toBeNull();
    });
  });
});

describe('releaseBotLock', () => {
  it('frees the bot', async () => {
    const { bot, account } = await setup();
    const lock = (await acquireBotLock({ connectionId: bot._id, account, requireActive: true }))!;

    await releaseBotLock(lock);

    expect(await lockOf(bot._id)).toBeUndefined();
  });

  it('never frees a lock that another worker took after this one lapsed', async () => {
    const { bot, account } = await setup();
    const mine = (await acquireBotLock({ connectionId: bot._id, account, requireActive: true }))!;
    // Mine lapsed (a step that took too long); another worker took the bot.
    await ConnectionModel.updateOne(
      { _id: bot._id },
      { signalLockUntil: new Date(Date.now() - 1_000) },
    );
    const theirs = (await acquireBotLock({ connectionId: bot._id, account, requireActive: true }))!;

    await releaseBotLock(mine);

    expect(await lockOf(bot._id)).toEqual(theirs.until);
  });
});

describe('diagnoseBlockedBot', () => {
  it('says the bot is held when that is all that stands in the way', async () => {
    const { bot, account } = await setup();
    await acquireBotLock({ connectionId: bot._id, account, requireActive: true });

    expect(await diagnoseBlockedBot({ connectionId: bot._id, account, requireActive: true })).toBe(
      'locked',
    );
  });

  it.each([
    ['paused', { status: 'paused' }, 'not_active'],
    ['disabled', { status: 'disabled' }, 'not_active'],
    ['on an unusable account', { 'account.isUsable': false }, 'account_unusable'],
  ])('says why when the bot is %s', async (_name, change, expected) => {
    const { bot, account } = await setup();
    await ConnectionModel.updateOne({ _id: bot._id }, change);

    expect(await diagnoseBlockedBot({ connectionId: bot._id, account, requireActive: true })).toBe(
      expected,
    );
  });

  it('says the account changed when the bot is on another sub-account, before it says anything else', async () => {
    const { bot } = await setup();
    await ConnectionModel.updateOne({ _id: bot._id }, { status: 'paused' });

    expect(
      await diagnoseBlockedBot({
        connectionId: bot._id,
        account: { exchange: 'binance', network: 'testnet', exchangeUid: 'elsewhere' },
        requireActive: true,
      }),
    ).toBe('account_changed');
  });

  it('says the bot is gone when it was deleted', async () => {
    const { bot, account } = await setup();
    await ConnectionModel.deleteOne({ _id: bot._id });

    expect(await diagnoseBlockedBot({ connectionId: bot._id, account, requireActive: true })).toBe(
      'gone',
    );
  });

  it('does not call a paused bot blocked when the order was already sent (that one is asked about, not stopped)', async () => {
    const { bot, account } = await setup();
    await ConnectionModel.updateOne({ _id: bot._id }, { status: 'paused' });

    expect(await diagnoseBlockedBot({ connectionId: bot._id, account, requireActive: false })).toBe(
      'locked',
    );
  });

  it('takes a bot for an automatic order only while the bot is automatic', async () => {
    const { bot, account } = await setup();
    await ConnectionModel.updateOne({ _id: bot._id }, { mode: 'manual' });

    const refused = await acquireBotLock({
      connectionId: bot._id,
      account,
      requireActive: true,
      requireAuto: true,
    });
    const allowed = await acquireBotLock({ connectionId: bot._id, account, requireActive: true });

    expect(refused).toBeNull();
    expect(allowed).not.toBeNull();
  });

  it('names a manual bot as the reason, but only when an automatic order asked', async () => {
    const { bot, account } = await setup();
    await ConnectionModel.updateOne({ _id: bot._id }, { mode: 'manual' });

    expect(
      await diagnoseBlockedBot({
        connectionId: bot._id,
        account,
        requireActive: true,
        requireAuto: true,
      }),
    ).toBe('mode_changed');
    expect(await diagnoseBlockedBot({ connectionId: bot._id, account, requireActive: true })).toBe(
      'locked',
    );
  });
});
