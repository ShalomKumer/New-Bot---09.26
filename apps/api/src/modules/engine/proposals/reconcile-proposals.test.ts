import { describe, expect, it, vi } from 'vitest';
import {
  BotModel,
  ConnectionModel,
  ProposalModel,
  UserModel,
} from '../../../platform/db/models.js';
import {
  seedBot,
  seedProposal,
  seedSignal,
  seedStrategy,
  seedUser,
} from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { reconcileProposals } from './reconcile-proposals.js';

useMemoryMongo();

const NOW = new Date('2026-06-01T12:30:00Z');

/** A manual bot of someone in good standing, with a proposal waiting for it. */
const scene = async () => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  const bot = await seedBot({ userId: user._id, strategyId: strategy._id, mode: 'manual' });
  const signal = await seedSignal(strategy._id, {
    receivedAt: new Date(NOW.getTime() - 60_000),
  });
  const proposal = await seedProposal(bot, signal);
  return { strategy, user, bot, signal, proposal };
};

const reconcile = () => reconcileProposals({ now: () => NOW });
const stateOf = async (id: unknown) => (await ProposalModel.findById(id).lean())?.state;

type Ids = { strategyId: unknown; botId: unknown; userId: unknown };

describe('reconcileProposals - a proposal that can no longer be traded is cancelled', () => {
  const cases: Array<[string, (ids: Ids) => Promise<unknown>]> = [
    [
      'the owner paused the bot',
      ({ botId }) => ConnectionModel.updateOne({ _id: botId }, { status: 'paused' }),
    ],
    [
      'the system disabled the bot',
      ({ botId }) => ConnectionModel.updateOne({ _id: botId }, { status: 'disabled' }),
    ],
    [
      'the strategy was switched off',
      ({ strategyId }) => BotModel.updateOne({ _id: strategyId }, { status: 'paused' }),
    ],
    [
      'the bot became automatic',
      ({ botId }) => ConnectionModel.updateOne({ _id: botId }, { mode: 'auto' }),
    ],
    [
      'the bot has no mode',
      ({ botId }) => ConnectionModel.updateOne({ _id: botId }, { $unset: { mode: 1 } }),
    ],
    [
      'the bot moved to another sub-account',
      ({ botId }) =>
        ConnectionModel.updateOne({ _id: botId }, { 'account.exchangeUid': 'another-account' }),
    ],
    [
      'the bot moved to another exchange',
      ({ botId }) => ConnectionModel.updateOne({ _id: botId }, { 'account.exchange': 'bybit' }),
    ],
    [
      'the exchange rejected the key',
      ({ botId }) => ConnectionModel.updateOne({ _id: botId }, { 'account.isUsable': false }),
    ],
    [
      'the owner is suspended',
      ({ userId }) => UserModel.updateOne({ _id: userId }, { status: 'suspended' }),
    ],
    [
      'the owner is closing the account',
      ({ userId }) => UserModel.updateOne({ _id: userId }, { status: 'closing' }),
    ],
  ];

  it.each(cases)('when %s', async (_name, spoil) => {
    const { strategy, user, bot, proposal } = await scene();
    await spoil({ strategyId: strategy._id, botId: bot._id, userId: user._id });

    const closed = await reconcile();

    expect(closed).toBe(1);
    expect(await ProposalModel.findById(proposal._id).lean()).toMatchObject({
      state: 'cancelled',
      decidedAt: NOW,
    });
  });

  it('leaves a proposal alone while its bot is an active manual bot on the same usable account, under a strategy that takes signals', async () => {
    const { proposal } = await scene();

    const closed = await reconcile();

    expect(closed).toBe(0);
    expect(await stateOf(proposal._id)).toBe('waiting');
  });

  it('erases the proposals of a bot that is gone: a bot takes its proposals with it', async () => {
    const { bot, proposal } = await scene();
    await ConnectionModel.deleteOne({ _id: bot._id });

    const closed = await reconcile();

    expect(closed).toBe(1);
    expect(await ProposalModel.findById(proposal._id)).toBeNull();
  });

  it('cancels only the proposals that cannot be traded, not the next bot’s', async () => {
    const first = await scene();
    const second = await scene();
    await ConnectionModel.updateOne({ _id: first.bot._id }, { status: 'paused' });

    await reconcile();

    expect(await stateOf(first.proposal._id)).toBe('cancelled');
    expect(await stateOf(second.proposal._id)).toBe('waiting');
  });

  it('never touches a proposal that is not waiting - the decision stands, whatever became of the bot', async () => {
    const { bot, proposal } = await scene();
    await ProposalModel.updateOne({ _id: proposal._id }, { state: 'approved', decidedAt: NOW });
    await ConnectionModel.updateOne({ _id: bot._id }, { status: 'paused' });

    expect(await reconcile()).toBe(0);
    expect(await stateOf(proposal._id)).toBe('approved');
  });

  it('does not overwrite an approval that lands at the same moment', async () => {
    const { bot, proposal } = await scene();
    await ConnectionModel.updateOne({ _id: bot._id }, { status: 'paused' });
    const original = ProposalModel.updateMany.bind(ProposalModel);
    // The person approves between the reading of the proposals and the closing of them.
    vi.spyOn(ProposalModel, 'updateMany').mockImplementationOnce(((...args: unknown[]) =>
      original({ _id: proposal._id }, { $set: { state: 'approved', decidedAt: NOW } }).then(() =>
        (original as (...a: unknown[]) => unknown)(...args),
      )) as never);

    await reconcile();
    vi.restoreAllMocks();

    expect(await stateOf(proposal._id)).toBe('approved');
  });

  it('does nothing when nothing waits', async () => {
    expect(await reconcile()).toBe(0);
  });
});
