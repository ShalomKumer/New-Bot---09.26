import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { BotStatus } from '@app/shared';
import {
  connectionAccountFixture,
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { ConnectionModel } from '../connections/connection.model.js';
import type { BotNotifier } from './bot-notifier.js';
import { createBotService } from './bot.service.js';
import { createFakeExchange } from '../../test/fake-exchange.js';

useMemoryMongo();

const env = createTestEnv();
const META = { ip: undefined, userAgent: undefined };

const setup = () => {
  const strategyDeactivated = vi.fn<BotNotifier['strategyDeactivated']>().mockResolvedValue();
  const strategyReactivated = vi.fn<BotNotifier['strategyReactivated']>().mockResolvedValue();
  const service = createBotService({
    env,
    logger: createTestLogger(env),
    notifier: { strategyDeactivated, strategyReactivated },
    markets: [createFakeExchange().adapter],
  });
  const adminId = new Types.ObjectId().toString();

  /** A bot driven to `status` along the documented lifecycle; the spy is reset afterwards. */
  const botIn = async (status: BotStatus) => {
    const { bot } = await service.create(
      {
        key: `bot-${new Types.ObjectId().toString()}`,
        name: 'Strategy',
        symbol: 'BTCUSDT',
        timeframe: '1D',
      },
      adminId,
      META,
    );
    const path: Record<BotStatus, BotStatus[]> = {
      draft: [],
      active: ['active'],
      paused: ['active', 'paused'],
      retired: ['active', 'retired'],
    };
    for (const step of path[status]) {
      await service.changeStatus(bot._id.toString(), { status: step }, adminId, META);
    }
    strategyDeactivated.mockClear();
    strategyReactivated.mockClear();
    return bot._id.toString();
  };

  const move = (id: string, status: BotStatus) =>
    service.changeStatus(id, { status }, adminId, META);

  return { strategyDeactivated, strategyReactivated, botIn, move };
};

describe('changeStatus and the deactivation notice', () => {
  it.each(['paused', 'retired'] as const)(
    'announces an active strategy being switched to %s, exactly once, by id and name',
    async (target) => {
      const { strategyDeactivated, botIn, move } = setup();
      const id = await botIn('active');

      await move(id, target);

      expect(strategyDeactivated).toHaveBeenCalledTimes(1);
      expect(strategyDeactivated).toHaveBeenCalledWith({ id, name: 'Strategy' });
    },
  );

  it('stays silent when publishing a draft', async () => {
    const { strategyDeactivated, botIn, move } = setup();
    const id = await botIn('draft');

    await move(id, 'active');

    expect(strategyDeactivated).not.toHaveBeenCalled();
  });

  it('stays silent when switching a paused strategy back on', async () => {
    const { strategyDeactivated, botIn, move } = setup();
    const id = await botIn('paused');

    await move(id, 'active');

    expect(strategyDeactivated).not.toHaveBeenCalled();
  });

  it('stays silent when an already-inactive strategy is retired - its users were told when it stopped', async () => {
    const { strategyDeactivated, botIn, move } = setup();
    const id = await botIn('paused');

    await move(id, 'retired');

    expect(strategyDeactivated).not.toHaveBeenCalled();
  });

  it('stays silent when the move is refused', async () => {
    const { strategyDeactivated, botIn, move } = setup();
    const id = await botIn('draft');

    await expect(move(id, 'paused')).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });

    expect(strategyDeactivated).not.toHaveBeenCalled();
  });

  it('announces once when two admins switch it off at the same moment', async () => {
    const { strategyDeactivated, botIn, move } = setup();
    const id = await botIn('active');

    const results = await Promise.allSettled([move(id, 'paused'), move(id, 'paused')]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(strategyDeactivated).toHaveBeenCalledTimes(1);
  });

  it('answers normally, without an unhandled rejection, even if the notifier rejects', async () => {
    const { strategyDeactivated, botIn, move } = setup();
    const id = await botIn('active');
    strategyDeactivated.mockRejectedValue(new Error('mail layer exploded'));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);

    try {
      const bot = await move(id, 'paused');
      await new Promise((resolve) => setImmediate(resolve));

      expect(bot.status).toBe('paused');
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('does not wait for the notice to finish before answering', async () => {
    const { strategyDeactivated, botIn, move } = setup();
    const id = await botIn('active');
    let finish: () => void = () => undefined;
    strategyDeactivated.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

    const bot = await move(id, 'paused');

    expect(bot.status).toBe('paused');
    finish();
  });
});

describe("the users' bots follow the strategy", () => {
  const addBot = (botId: string, status: 'active' | 'paused' | 'disabled', extra = {}) =>
    ConnectionModel.create({
      userId: new Types.ObjectId(),
      botId,
      account: connectionAccountFixture(),
      status,
      ...extra,
    });

  it.each(['paused', 'retired'] as const)(
    'stops every running bot on a strategy switched to %s, and says why',
    async (target) => {
      const { botIn, move } = setup();
      const id = await botIn('active');
      const running = await addBot(id, 'active');
      const alsoRunning = await addBot(id, 'active');

      await move(id, target);

      for (const connection of [running, alsoRunning]) {
        const stored = await ConnectionModel.findById(connection._id);
        expect(stored?.status).toBe('paused');
        expect(stored?.pauseReason).toBe('strategy_deactivated');
      }
    },
  );

  it('stops the bots before it answers, so nothing is left running on an off strategy', async () => {
    const { botIn, move } = setup();
    const id = await botIn('active');
    const running = await addBot(id, 'active');

    await move(id, 'paused');

    expect((await ConnectionModel.findById(running._id))?.status).toBe('paused');
  });

  it('leaves other strategies, owner-paused bots and system-disabled bots exactly as they were', async () => {
    const { botIn, move } = setup();
    const id = await botIn('active');
    const otherStrategy = await botIn('active');
    const ownerPaused = await addBot(id, 'paused');
    const disabled = await addBot(id, 'disabled', { disabledReason: 'bad key' });
    const elsewhere = await addBot(otherStrategy, 'active');

    await move(id, 'paused');

    const storedOwnerPaused = await ConnectionModel.findById(ownerPaused._id);
    expect(storedOwnerPaused?.status).toBe('paused');
    expect(storedOwnerPaused?.pauseReason).toBeUndefined();
    const storedDisabled = await ConnectionModel.findById(disabled._id);
    expect(storedDisabled?.status).toBe('disabled');
    expect(storedDisabled?.disabledReason).toBe('bad key');
    expect((await ConnectionModel.findById(elsewhere._id))?.status).toBe('active');
  });

  it('does not bring the bots back when the strategy comes back - only their owner can', async () => {
    const { botIn, move } = setup();
    const id = await botIn('active');
    const running = await addBot(id, 'active');
    await move(id, 'paused');

    await move(id, 'active');

    const stored = await ConnectionModel.findById(running._id);
    expect(stored?.status).toBe('paused');
    expect(stored?.pauseReason).toBe('strategy_deactivated');
  });

  it('repairs a bot a failed first pass left running, when the strategy comes back', async () => {
    const { botIn, move } = setup();
    const id = await botIn('paused');
    const stray = await addBot(id, 'active');

    await move(id, 'active');

    const stored = await ConnectionModel.findById(stray._id);
    expect(stored?.status).toBe('paused');
    expect(stored?.pauseReason).toBe('strategy_deactivated');
  });

  it('announces a strategy coming back exactly once - and only when it was switched off before', async () => {
    const { strategyReactivated, strategyDeactivated, botIn, move } = setup();
    const fromPaused = await botIn('paused');
    const fromDraft = await botIn('draft');

    await move(fromDraft, 'active');
    expect(strategyReactivated).not.toHaveBeenCalled();

    await move(fromPaused, 'active');
    expect(strategyReactivated).toHaveBeenCalledTimes(1);
    expect(strategyReactivated).toHaveBeenCalledWith({ id: fromPaused, name: 'Strategy' });
    expect(strategyDeactivated).not.toHaveBeenCalled();
  });

  it('records how many bots it stopped, and why', async () => {
    const { botIn, move } = setup();
    const id = await botIn('active');
    await addBot(id, 'active');
    await addBot(id, 'active');

    await move(id, 'paused');

    await vi.waitFor(async () => {
      const entry = await AuditLogModel.findOne({ action: 'bot.connections_paused', targetId: id });
      expect(entry?.metadata).toMatchObject({ count: 2, cause: 'switched_off' });
    });
  });

  it('still switches the strategy off, tells the users, and repairs the stray bot when it returns, if the pause fails', async () => {
    const { strategyDeactivated, botIn, move } = setup();
    const id = await botIn('active');
    const running = await addBot(id, 'active');
    vi.spyOn(ConnectionModel, 'updateMany').mockRejectedValueOnce(new Error('db hiccup'));

    const bot = await move(id, 'paused');

    // The stop itself stands: the strategy is off and the users are told...
    expect(bot.status).toBe('paused');
    expect(strategyDeactivated).toHaveBeenCalledTimes(1);
    // ...the bot was left running (loudly logged), and nothing has touched it yet.
    expect((await ConnectionModel.findById(running._id))?.status).toBe('active');

    await move(id, 'active');

    const repaired = await ConnectionModel.findById(running._id);
    expect(repaired?.status).toBe('paused');
    expect(repaired?.pauseReason).toBe('strategy_deactivated');
  });

  it('does not pause anything for a refused move', async () => {
    const { botIn, move } = setup();
    const id = await botIn('draft');
    const running = await addBot(id, 'active');

    await expect(move(id, 'paused')).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });

    expect((await ConnectionModel.findById(running._id))?.status).toBe('active');
  });
});
