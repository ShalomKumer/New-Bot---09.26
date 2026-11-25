import { describe, expect, it } from 'vitest';
import { ConnectionModel } from '../../../platform/db/models.js';
import { seedBot, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { createTestEnv, useMemoryMongo } from '../../../test/helpers.js';
import type { AuditEntry, AuditService } from '../../audit/audit.service.js';
import { developmentOnlyProblem, markBotAuto } from './mark-bot-auto.js';

useMemoryMongo();

const audits: AuditEntry[] = [];
const audit: AuditService = {
  record: (entry) => void audits.push(entry),
  recordStrict: (entry) => {
    audits.push(entry);
    return Promise.resolve();
  },
};

describe('developmentOnlyProblem', () => {
  it('lets it run on a development machine that talks to the testnet', () => {
    expect(
      developmentOnlyProblem(
        createTestEnv({ NODE_ENV: 'development', BINANCE_NETWORK: 'testnet' }),
      ),
    ).toBeNull();
    expect(
      developmentOnlyProblem(createTestEnv({ NODE_ENV: 'test', BINANCE_NETWORK: 'testnet' })),
    ).toBeNull();
  });

  it('refuses production, whatever else is set', () => {
    // A real production environment cannot name a network at all (it refuses to boot), so the check is made on a copy.
    const production = {
      ...createTestEnv({ BINANCE_NETWORK: 'testnet' }),
      NODE_ENV: 'production' as const,
    };

    expect(developmentOnlyProblem(production)).toBe('production');
    expect(developmentOnlyProblem({ ...production, BINANCE_NETWORK: undefined })).toBe(
      'production',
    );
  });

  it('refuses a machine that is not on the testnet', () => {
    expect(developmentOnlyProblem(createTestEnv({ NODE_ENV: 'development' }))).toBe('not_testnet');
  });
});

describe('markBotAuto', () => {
  it('marks one bot of one person on one strategy as automatic, and records it', async () => {
    audits.length = 0;
    const strategy = await seedStrategy({ key: 'ichimoku-ada-usdt-4h' });
    const user = await seedUser({ email: 'owner@example.com' });
    const bot = await seedBot({ userId: user._id, strategyId: strategy._id, mode: undefined });
    await ConnectionModel.collection.updateOne({ _id: bot._id }, { $unset: { mode: 1 } });

    const result = await markBotAuto({
      email: ' Owner@Example.com ',
      strategyKey: 'ichimoku-ada-usdt-4h',
      audit,
    });

    expect(result).toBe('marked');
    expect((await ConnectionModel.findById(bot._id))?.mode).toBe('auto');
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'connection.mode_change',
      targetType: 'connection',
      targetId: bot._id.toString(),
      metadata: { from: null, to: 'auto', via: 'development_script' },
    });
  });

  it('changes nothing for anyone else', async () => {
    const strategy = await seedStrategy({ key: 'shared-strategy' });
    const mine = await seedUser({ email: 'mine@example.com' });
    const theirs = await seedUser({ email: 'theirs@example.com' });
    const myBot = await seedBot({ userId: mine._id, strategyId: strategy._id });
    const theirBot = await seedBot({ userId: theirs._id, strategyId: strategy._id });
    await ConnectionModel.collection.updateMany({}, { $unset: { mode: 1 } });

    await markBotAuto({ email: 'mine@example.com', strategyKey: 'shared-strategy', audit });

    expect((await ConnectionModel.findById(myBot._id))?.mode).toBe('auto');
    expect((await ConnectionModel.findById(theirBot._id))?.mode).toBeUndefined();
  });

  it.each([
    [
      'an account that does not exist',
      { email: 'nobody@example.com', strategyKey: 'k' },
      'user_not_found',
    ],
    [
      'a strategy that does not exist',
      { email: 'owner2@example.com', strategyKey: 'nope' },
      'strategy_not_found',
    ],
  ])('says so for %s, and writes nothing', async (_name, input, expected) => {
    audits.length = 0;
    await seedUser({ email: 'owner2@example.com' });

    expect(await markBotAuto({ ...input, audit })).toBe(expected);
    expect(audits).toHaveLength(0);
  });

  it('says so when the person has no bot on that strategy', async () => {
    await seedStrategy({ key: 'lonely' });
    await seedUser({ email: 'nobot@example.com' });

    expect(await markBotAuto({ email: 'nobot@example.com', strategyKey: 'lonely', audit })).toBe(
      'bot_not_found',
    );
  });

  it('never makes a bot of the REAL market automatic: it skips the password and the code, which real money always needs', async () => {
    audits.length = 0;
    const strategy = await seedStrategy({ key: 'real-money' });
    const user = await seedUser({ email: 'real@example.com' });
    const bot = await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      mode: 'manual',
      account: { network: 'mainnet' },
    });

    expect(await markBotAuto({ email: 'real@example.com', strategyKey: 'real-money', audit })).toBe(
      'real_money_bot',
    );

    expect((await ConnectionModel.findById(bot._id))?.mode).toBe('manual');
    expect(audits).toHaveLength(0);
  });

  it('does not write or record anything when the bot is already automatic', async () => {
    audits.length = 0;
    const strategy = await seedStrategy({ key: 'already' });
    const user = await seedUser({ email: 'already@example.com' });
    await seedBot({ userId: user._id, strategyId: strategy._id });

    expect(await markBotAuto({ email: 'already@example.com', strategyKey: 'already', audit })).toBe(
      'already_auto',
    );
    expect(audits).toHaveLength(0);
  });
});
