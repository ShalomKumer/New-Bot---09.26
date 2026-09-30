import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { BotStatus } from '@app/shared';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../test/helpers.js';
import type { BotNotifier } from './bot-notifier.js';
import { createBotService } from './bot.service.js';

useMemoryMongo();

const env = createTestEnv();
const META = { ip: undefined, userAgent: undefined };

const setup = () => {
  const strategyDeactivated = vi.fn<BotNotifier['strategyDeactivated']>().mockResolvedValue();
  const service = createBotService({
    env,
    logger: createTestLogger(env),
    notifier: { strategyDeactivated },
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
    return bot._id.toString();
  };

  const move = (id: string, status: BotStatus) =>
    service.changeStatus(id, { status }, adminId, META);

  return { strategyDeactivated, botIn, move };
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
