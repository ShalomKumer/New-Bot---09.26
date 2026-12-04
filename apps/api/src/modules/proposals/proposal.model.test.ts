import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  seedBot,
  seedProposal,
  seedSignal,
  seedStrategy,
  seedUser,
} from '../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../test/helpers.js';
import { ProposalModel } from '../../platform/db/models.js';

useMemoryMongo();

/** A manual bot on a strategy, and a signal for it. */
const scene = async () => {
  const user = await seedUser();
  const strategy = await seedStrategy();
  const bot = await seedBot({ userId: user._id, strategyId: strategy._id, mode: 'manual' });
  const signal = await seedSignal(strategy._id);
  return { user, strategy, bot, signal, strategyId: strategy._id };
};

const isDuplicate = (error: unknown): boolean => (error as { code?: number }).code === 11000;

describe('the proposal indexes', () => {
  it('give a signal at most one proposal per bot', async () => {
    const { bot, signal } = await scene();
    await seedProposal(bot, signal);

    await expect(seedProposal(bot, signal, { state: 'skipped' })).rejects.toSatisfy(isDuplicate);
    expect(await ProposalModel.countDocuments()).toBe(1);
  });

  it('give a bot at most one waiting proposal, whatever signal it is for', async () => {
    const { bot, signal, strategyId } = await scene();
    await seedProposal(bot, signal);
    const newer = await seedSignal(strategyId, { action: 'sell' });

    await expect(seedProposal(bot, newer)).rejects.toSatisfy(isDuplicate);
    expect(await ProposalModel.countDocuments({ state: 'waiting' })).toBe(1);
  });

  it('let a bot keep any number of closed proposals beside the waiting one', async () => {
    const { bot, signal, strategyId } = await scene();
    await seedProposal(bot, signal, { state: 'replaced' });
    const second = await seedSignal(strategyId, { action: 'sell' });
    await seedProposal(bot, second, { state: 'skipped' });
    const third = await seedSignal(strategyId);
    await seedProposal(bot, third);

    expect(await ProposalModel.countDocuments()).toBe(3);
    expect(await ProposalModel.countDocuments({ state: 'waiting' })).toBe(1);
  });

  it('let a bot keep many closed proposals of the SAME state (the rule is about waiting only)', async () => {
    const { bot, strategyId } = await scene();
    for (const state of ['skipped', 'skipped', 'approved', 'approved', 'cancelled', 'cancelled']) {
      const signal = await seedSignal(strategyId);
      await seedProposal(bot, signal, { state });
    }

    expect(await ProposalModel.countDocuments()).toBe(6);
  });

  it('let a new proposal wait once the old one has left the waiting state', async () => {
    const { bot, signal, strategyId } = await scene();
    const first = await seedProposal(bot, signal);
    await ProposalModel.updateOne({ _id: first._id }, { $set: { state: 'approved' } });

    const next = await seedSignal(strategyId, { action: 'sell' });
    await expect(seedProposal(bot, next)).resolves.toBeDefined();
  });

  it('let two bots each wait on the same signal', async () => {
    const { strategy, signal, bot } = await scene();
    const other = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'manual',
    });

    await seedProposal(bot, signal);
    await expect(seedProposal(other, signal)).resolves.toBeDefined();
  });

  it('refuse a proposal that names no state of the list', async () => {
    const { bot, signal } = await scene();
    await expect(seedProposal(bot, signal, { state: 'approvedish' })).rejects.toThrow();
  });

  it('count the warning from the signal, not from the moment the row is made, and keep no cap', async () => {
    const { bot, strategyId } = await scene();
    const signal = await seedSignal(strategyId, { receivedAt: new Date('2026-06-01T12:00:00Z') });
    const proposal = await seedProposal(bot, signal);

    expect(proposal.warnAt.toISOString()).toBe('2026-06-01T12:30:00.000Z');
    expect(Object.keys(ProposalModel.schema.paths)).not.toContain('expiresAt');
    expect(proposal.state).toBe('waiting');
    expect(proposal.signalId).toBeInstanceOf(Types.ObjectId);
  });
});
