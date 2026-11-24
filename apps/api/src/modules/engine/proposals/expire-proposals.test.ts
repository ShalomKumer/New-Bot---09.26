import { describe, expect, it } from 'vitest';
import { ProposalModel } from '../../../platform/db/models.js';
import {
  seedBot,
  seedProposal,
  seedSignal,
  seedStrategy,
  seedUser,
} from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { expireProposals } from './expire-proposals.js';

useMemoryMongo();

const NOW = new Date('2026-06-02T12:00:00Z');

/** A manual bot with one proposal whose cap is `expiresAt`. */
const proposalExpiringAt = async (expiresAt: Date, overrides: Record<string, unknown> = {}) => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  const bot = await seedBot({ userId: user._id, strategyId: strategy._id, mode: 'manual' });
  const signal = await seedSignal(strategy._id, {
    receivedAt: new Date(NOW.getTime() - 86_400_000),
  });
  return seedProposal(bot, signal, { expiresAt, ...overrides });
};

describe('expireProposals', () => {
  it('expires a waiting proposal whose cap has passed, and says when', async () => {
    const proposal = await proposalExpiringAt(new Date(NOW.getTime() - 1));

    const count = await expireProposals({ now: () => NOW });

    expect(count).toBe(1);
    const row = await ProposalModel.findById(proposal._id).lean();
    expect(row).toMatchObject({ state: 'expired', decidedAt: NOW });
  });

  it('expires one whose cap is exactly now, and leaves one that has a millisecond left', async () => {
    const atTheCap = await proposalExpiringAt(NOW);
    const justBefore = await proposalExpiringAt(new Date(NOW.getTime() + 1));

    await expireProposals({ now: () => NOW });

    expect((await ProposalModel.findById(atTheCap._id).lean())?.state).toBe('expired');
    expect((await ProposalModel.findById(justBefore._id).lean())?.state).toBe('waiting');
  });

  it('counts from the cap the proposal was made with, whatever the constant says today', async () => {
    const longCap = await proposalExpiringAt(new Date(NOW.getTime() + 30 * 86_400_000));

    await expireProposals({ now: () => NOW });

    expect((await ProposalModel.findById(longCap._id).lean())?.state).toBe('waiting');
  });

  it('leaves every proposal that is not waiting as it was, so a decision is never overwritten', async () => {
    const past = new Date(NOW.getTime() - 60_000);
    const approved = await proposalExpiringAt(past, { state: 'approved', decidedAt: past });
    const skipped = await proposalExpiringAt(past, { state: 'skipped', decidedAt: past });
    const cancelled = await proposalExpiringAt(past, { state: 'cancelled', decidedAt: past });

    const count = await expireProposals({ now: () => NOW });

    expect(count).toBe(0);
    for (const [proposal, state] of [
      [approved, 'approved'],
      [skipped, 'skipped'],
      [cancelled, 'cancelled'],
    ] as const) {
      expect((await ProposalModel.findById(proposal._id).lean())?.state).toBe(state);
    }
  });

  it('does nothing when nothing waits', async () => {
    expect(await expireProposals({ now: () => NOW })).toBe(0);
  });
});
