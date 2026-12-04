import { describe, expect, it, vi } from 'vitest';
import { ConnectionModel, ProposalModel } from '../../../platform/db/models.js';
import {
  seedBot,
  seedProposal,
  seedSignal,
  seedStrategy,
  seedUser,
} from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { reconcileProposals } from './reconcile-proposals.js';

// A page of two, so that a handful of proposals is "more than a page".
vi.mock('../engine.constants.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../engine.constants.js')>()),
  PROPOSALS_PER_TICK: 2,
}));

useMemoryMongo();

const NOW = new Date('2026-06-01T12:30:00Z');

describe('reconcileProposals - a proposal never expires, so none may be left out of the check (ADR-11)', () => {
  it('goes through every page: a proposal far down the list of waiting ones is still cancelled', async () => {
    const strategy = await seedStrategy();
    const signal = await seedSignal(strategy._id, { receivedAt: new Date(NOW.getTime() - 60_000) });
    const proposals = [];
    for (let i = 0; i < 5; i += 1) {
      const user = await seedUser();
      const bot = await seedBot({ userId: user._id, strategyId: strategy._id, mode: 'manual' });
      proposals.push({ bot, proposal: await seedProposal(bot, signal) });
    }
    // The bot that comes LAST in the order of the check is the one that was paused.
    const last = [...proposals].sort((a, b) =>
      a.bot._id.toString().localeCompare(b.bot._id.toString()),
    )[proposals.length - 1];
    await ConnectionModel.updateOne({ _id: last?.bot._id }, { status: 'paused' });

    const closed = await reconcileProposals({ now: () => NOW });

    expect(closed).toBe(1);
    const states = await ProposalModel.find().select('state connectionId').lean();
    for (const { bot, proposal } of proposals) {
      const state = states.find((row) => row._id.equals(proposal._id))?.state;
      expect(state).toBe(bot._id.equals(last?.bot._id) ? 'cancelled' : 'waiting');
    }
  });

  it('is done after one page when fewer than a page wait', async () => {
    const strategy = await seedStrategy();
    const signal = await seedSignal(strategy._id, { receivedAt: new Date(NOW.getTime() - 60_000) });
    const user = await seedUser();
    const bot = await seedBot({ userId: user._id, strategyId: strategy._id, mode: 'manual' });
    await seedProposal(bot, signal);

    expect(await reconcileProposals({ now: () => NOW })).toBe(0);
  });
});
