import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionModel } from '../../../platform/db/models.js';
import { seedBot, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { createEngineHarness } from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { pauseForRejectedKey, type PauseOutcome } from './pause-for-rejected-key.js';

useMemoryMongo();

const { audits, keyNotices, lines, logger, audit, now, notifyKeyRejected, reset } =
  createEngineHarness();
beforeEach(reset);
afterEach(() => vi.restoreAllMocks());

const aBot = async (overrides: Record<string, unknown> = {}) => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  return seedBot({ userId: user._id, strategyId: strategy._id, ...overrides });
};

const pause = (
  bot: Awaited<ReturnType<typeof aBot>>,
  over: { exchangeUid?: string; keyIv?: string; source?: 'order' | 'monitor' } = {},
): Promise<PauseOutcome> =>
  pauseForRejectedKey({
    target: {
      connectionId: bot._id,
      network: 'testnet',
      exchangeUid: over.exchangeUid ?? bot.account.exchangeUid,
      ...(over.keyIv !== undefined ? { keyIv: over.keyIv } : {}),
    },
    reason: 'invalid_credentials',
    source: over.source ?? 'monitor',
    audit,
    logger,
    now,
    notify: notifyKeyRejected,
  });

describe('pauseForRejectedKey', () => {
  it('stops a running bot for its key: paused, the reason kept, the account unusable, the stop on the record, the owner told', async () => {
    const bot = await aBot();

    expect(await pause(bot)).toBe('paused');

    const stored = await ConnectionModel.findById(bot._id).lean();
    expect(stored).toMatchObject({ status: 'paused', pauseReason: 'key_rejected' });
    expect(stored?.account).toMatchObject({ isUsable: false, lastErrorAt: now() });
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

  it('two refusals of one bot stop it once: the second only marks, and only the first tells the owner', async () => {
    const bot = await aBot();

    const outcomes = await Promise.all([pause(bot), pause(bot)]);

    expect([...outcomes].sort()).toEqual(['marked', 'paused']);
    expect(keyNotices).toEqual([bot._id.toString()]);
    expect(audits.filter((entry) => entry.metadata?.['paused'] === true)).toHaveLength(1);
  });

  it('only marks the account of a bot its owner had paused: its state and its reason stay, and nobody is told', async () => {
    const bot = await aBot({ status: 'paused' });

    expect(await pause(bot)).toBe('marked');

    const stored = await ConnectionModel.findById(bot._id).lean();
    expect(stored?.status).toBe('paused');
    expect(stored?.pauseReason).toBeUndefined();
    expect(stored?.account.isUsable).toBe(false);
    expect(keyNotices).toEqual([]);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.metadata).toMatchObject({ paused: false });
  });

  it('leaves a bot the system disabled as it is, and its reason', async () => {
    const bot = await aBot({ status: 'disabled', disabledReason: 'no balance' });

    expect(await pause(bot)).toBe('marked');

    const stored = await ConnectionModel.findById(bot._id).lean();
    expect(stored).toMatchObject({ status: 'disabled', disabledReason: 'no balance' });
    expect(keyNotices).toEqual([]);
  });

  it.each([
    ['another account', { exchangeUid: 'some-other-account' }],
    ['another key', { keyIv: 'b3RoZXI=' }],
  ])(
    'writes nothing when the bot now holds %s: nothing changed, nothing recorded, nobody told',
    async (_name, over) => {
      const bot = await aBot();

      expect(await pause(bot, over)).toBe('unchanged');

      const stored = await ConnectionModel.findById(bot._id).lean();
      expect(stored).toMatchObject({ status: 'active' });
      expect(stored?.account.isUsable).toBe(true);
      expect(stored?.pauseReason).toBeUndefined();
      expect(keyNotices).toEqual([]);
      expect(audits).toEqual([]);
    },
  );

  it('stops a bot only for the key that was refused: the same key still matches', async () => {
    const bot = await aBot();
    const sealed = await ConnectionModel.findById(bot._id)
      .select('+account.apiKeyEncrypted')
      .lean();

    expect(await pause(bot, { keyIv: sealed?.account.apiKeyEncrypted.iv ?? 'missing' })).toBe(
      'paused',
    );
  });

  it('does nothing for a bot that is gone', async () => {
    const bot = await aBot();
    await ConnectionModel.deleteOne({ _id: bot._id });

    expect(await pause(bot)).toBe('unchanged');
    expect(keyNotices).toEqual([]);
    expect(audits).toEqual([]);
  });

  it('keeps the stop and goes on when the notice throws: the caller still ends its order, and the log says only the kind of failure', async () => {
    const bot = await aBot();

    const outcome = await pauseForRejectedKey({
      target: {
        connectionId: bot._id,
        network: 'testnet',
        exchangeUid: bot.account.exchangeUid,
      },
      reason: 'invalid_credentials',
      source: 'monitor',
      audit,
      logger,
      now,
      notify: () => Promise.reject(new Error('smtp down for someone@example.com')),
    });

    expect(outcome).toBe('paused');
    expect((await ConnectionModel.findById(bot._id).lean())?.status).toBe('paused');
    expect(lines.join(' ')).toContain('The notice of a bot stopped for its key threw');
    expect(lines.join(' ')).not.toContain('someone@example.com');
  });

  it('waits for the notice - it only writes a row in the outbox - and hands it the moment of the stop, so the letter prints when the bot stopped and not when it was sent', async () => {
    const bot = await aBot();
    const told: Array<[string, Date]> = [];
    let finished = false;

    const outcome = await pauseForRejectedKey({
      target: {
        connectionId: bot._id,
        network: 'testnet',
        exchangeUid: bot.account.exchangeUid,
      },
      reason: 'invalid_credentials',
      source: 'order',
      audit,
      logger,
      now,
      notify: async (connectionId, at) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        told.push([connectionId.toString(), at]);
        finished = true;
      },
    });

    expect(outcome).toBe('paused');
    expect(finished).toBe(true);
    expect(told).toEqual([[bot._id.toString(), now()]]);
  });

  it('stops a bot its owner turned on between the two writes, instead of leaving it active with an account that never trades', async () => {
    const bot = await aBot({ status: 'paused' });
    const original = ConnectionModel.updateOne.bind(ConnectionModel) as unknown as (
      ...args: unknown[]
    ) => Promise<unknown>;
    let calls = 0;
    // The first write finds the bot paused and misses; the owner turns it on before the second one is made.
    vi.spyOn(ConnectionModel, 'updateOne').mockImplementation(((...args: unknown[]) => {
      calls += 1;
      if (calls !== 1) return original(...args);
      return original(...args).then(async (result) => {
        await ConnectionModel.collection.updateOne(
          { _id: bot._id },
          { $set: { status: 'active' } },
        );
        return result;
      });
    }) as never);

    expect(await pause(bot)).toBe('paused');

    const stored = await ConnectionModel.findById(bot._id).lean();
    expect(stored).toMatchObject({ status: 'paused', pauseReason: 'key_rejected' });
    expect(stored?.account.isUsable).toBe(false);
    expect(keyNotices).toEqual([bot._id.toString()]);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.metadata).toMatchObject({ paused: true });
  });
});
