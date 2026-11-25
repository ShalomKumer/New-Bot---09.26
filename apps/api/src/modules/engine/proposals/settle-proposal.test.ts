import type { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { PROPOSAL_EXPIRES_AFTER_MS, PROPOSAL_WARN_AFTER_MS, type OrderSide } from '@app/shared';
import { OrderModel, ProposalModel } from '../../../platform/db/models.js';
import { seedBot, seedSignal, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import type { EligibleConnection } from '../fan-out/eligible-connections.js';
import { settleProposal } from './settle-proposal.js';

useMemoryMongo();

const BASE = new Date('2026-06-01T12:00:00Z');
const at = (minutes: number): Date => new Date(BASE.getTime() + minutes * 60_000);
const NOW = at(60);

/** A strategy and a manual bot on it, made well before any signal. */
const scene = async () => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  const connection = await seedBot({
    userId: user._id,
    strategyId: strategy._id,
    mode: 'manual',
    createdAt: new Date(BASE.getTime() - 3_600_000),
  });
  const bot: EligibleConnection = {
    connectionId: connection._id,
    userId: user._id,
    exchange: connection.account.exchange,
    network: connection.account.network,
    exchangeUid: connection.account.exchangeUid,
    accountLabel: connection.account.label,
    mode: 'manual',
  };
  const signalAt = (minutes: number, action: OrderSide) =>
    seedSignal(strategy._id, { action, receivedAt: at(minutes), status: 'processing' });
  return { strategy, user, connection, bot, signalAt };
};

const settle = (signal: Parameters<typeof settleProposal>[0]['signal'], bot: EligibleConnection) =>
  settleProposal({ signal, bot, now: NOW });

const stateOf = async (signalId: Types.ObjectId) =>
  (await ProposalModel.findOne({ signalId }).lean())?.state;

const waitingCount = (connectionId: Types.ObjectId) =>
  ProposalModel.countDocuments({ connectionId, state: 'waiting' });

describe('settleProposal - a bot with nothing waiting', () => {
  it('makes a waiting proposal with what an order needs later, and the warning and the cap counted from the signal', async () => {
    const { bot, signalAt, strategy, user } = await scene();
    const signal = await signalAt(0, 'buy');

    const outcome = await settle(signal, bot);

    expect(outcome).toBe('waiting');
    const proposal = await ProposalModel.findOne({ signalId: signal._id }).lean();
    expect(proposal).toMatchObject({
      state: 'waiting',
      userId: user._id,
      strategyId: strategy._id,
      connectionId: bot.connectionId,
      exchange: bot.exchange,
      symbol: 'BTCUSDT',
      side: 'buy',
      price: '45000.5',
      accountExchangeUid: bot.exchangeUid,
      network: bot.network,
      accountLabel: bot.accountLabel,
    });
    expect(proposal?.signalReceivedAt).toEqual(at(0));
    expect(proposal?.warnAt).toEqual(new Date(at(0).getTime() + PROPOSAL_WARN_AFTER_MS));
    expect(proposal?.expiresAt).toEqual(new Date(at(0).getTime() + PROPOSAL_EXPIRES_AFTER_MS));
    expect(proposal?.decidedAt).toBeUndefined();
    expect(proposal?.closedBy).toBeUndefined();
  });

  it('writes the network of the bot on the proposal, so an approval makes an order of the same market', async () => {
    const { strategy, user, signalAt } = await scene();
    const real = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'manual',
      account: { network: 'mainnet' },
      createdAt: new Date(BASE.getTime() - 3_600_000),
    });
    const realBot: EligibleConnection = {
      connectionId: real._id,
      userId: real.userId,
      exchange: real.account.exchange,
      network: real.account.network,
      exchangeUid: real.account.exchangeUid,
      accountLabel: real.account.label,
      mode: 'manual',
    };
    void user;

    await settle(await signalAt(0, 'buy'), realBot);

    expect((await ProposalModel.findOne({ connectionId: real._id }).lean())?.network).toBe(
      'mainnet',
    );
  });

  it('makes no proposal for a signal that already made an order for the bot (it was made manual after the fan-out first ran)', async () => {
    const { bot, signalAt, strategy } = await scene();
    const signal = await signalAt(0, 'buy');
    await OrderModel.create({
      signalId: signal._id,
      connectionId: bot.connectionId,
      userId: bot.userId,
      strategyId: strategy._id,
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      clientOrderId: 'order-of-the-automatic-run',
      signalReceivedAt: signal.receivedAt,
      notAfter: new Date(signal.receivedAt.getTime() + 600_000),
      accountExchangeUid: bot.exchangeUid,
      network: bot.network,
      accountLabel: bot.accountLabel,
    });

    const outcome = await settle(signal, bot);

    expect(outcome).toBe('exists');
    expect(await ProposalModel.countDocuments()).toBe(0);
  });

  it('writes nothing twice when it runs again for the same signal', async () => {
    const { bot, signalAt } = await scene();
    const signal = await signalAt(0, 'buy');

    await settle(signal, bot);
    const again = await settle(signal, bot);

    expect(again).toBe('exists');
    expect(await ProposalModel.countDocuments()).toBe(1);
    // The proposal that waits is left exactly as it was: a repeat must never close it as "replaced by itself".
    const proposal = await ProposalModel.findOne({ signalId: signal._id }).lean();
    expect(proposal?.state).toBe('waiting');
    expect(proposal?.closedBy).toBeUndefined();
  });
});

describe('settleProposal - a new signal and the proposal that waits', () => {
  it('of the SAME side replaces it: the older is replaced by the newer, and only the newer waits', async () => {
    const { bot, signalAt } = await scene();
    const first = await signalAt(0, 'buy');
    const second = await signalAt(5, 'buy');
    await settle(first, bot);

    const outcome = await settle(second, bot);

    expect(outcome).toBe('replaced_older');
    expect(await stateOf(first._id)).toBe('replaced');
    expect((await ProposalModel.findOne({ signalId: first._id }).lean())?.closedBy).toEqual(
      second._id,
    );
    expect((await ProposalModel.findOne({ signalId: first._id }).lean())?.decidedAt).toEqual(NOW);
    expect(await stateOf(second._id)).toBe('waiting');
    expect(await waitingCount(bot.connectionId)).toBe(1);
  });

  it('of the OTHER side cancels both out: nothing waits, and both rows are kept', async () => {
    const { bot, signalAt } = await scene();
    const buy = await signalAt(0, 'buy');
    const sell = await signalAt(5, 'sell');
    await settle(buy, bot);

    const outcome = await settle(sell, bot);

    expect(outcome).toBe('cancelled_out');
    expect(await stateOf(buy._id)).toBe('cancelled_out');
    expect(await stateOf(sell._id)).toBe('cancelled_out');
    expect((await ProposalModel.findOne({ signalId: buy._id }).lean())?.closedBy).toEqual(sell._id);
    expect((await ProposalModel.findOne({ signalId: sell._id }).lean())?.closedBy).toEqual(buy._id);
    expect(await waitingCount(bot.connectionId)).toBe(0);
  });

  it('works the same way round: a waiting SELL and a new buy cancel out, and the coin stays where it is', async () => {
    const { bot, signalAt } = await scene();
    const sell = await signalAt(0, 'sell');
    const buy = await signalAt(5, 'buy');
    await settle(sell, bot);

    await settle(buy, bot);

    expect(await stateOf(sell._id)).toBe('cancelled_out');
    expect(await stateOf(buy._id)).toBe('cancelled_out');
    expect(await waitingCount(bot.connectionId)).toBe(0);
  });

  it('buy, sell, buy: the first two cancel out and the third waits', async () => {
    const { bot, signalAt } = await scene();
    const [a, b, c] = [
      await signalAt(0, 'buy'),
      await signalAt(5, 'sell'),
      await signalAt(10, 'buy'),
    ];

    await settle(a, bot);
    await settle(b, bot);
    const outcome = await settle(c, bot);

    expect(outcome).toBe('waiting');
    expect([await stateOf(a._id), await stateOf(b._id), await stateOf(c._id)]).toEqual([
      'cancelled_out',
      'cancelled_out',
      'waiting',
    ]);
  });

  it('buy, buy, sell: the first is replaced and the other two cancel out', async () => {
    const { bot, signalAt } = await scene();
    const [a, b, c] = [
      await signalAt(0, 'buy'),
      await signalAt(5, 'buy'),
      await signalAt(10, 'sell'),
    ];

    await settle(a, bot);
    await settle(b, bot);
    await settle(c, bot);

    expect([await stateOf(a._id), await stateOf(b._id), await stateOf(c._id)]).toEqual([
      'replaced',
      'cancelled_out',
      'cancelled_out',
    ]);
    expect(await waitingCount(bot.connectionId)).toBe(0);
  });

  it('never touches a proposal that was already decided: an approved buy is not cancelled by a later sell, which waits', async () => {
    const { bot, signalAt } = await scene();
    const buy = await signalAt(0, 'buy');
    const sell = await signalAt(5, 'sell');
    await settle(buy, bot);
    await ProposalModel.updateOne({ signalId: buy._id }, { $set: { state: 'approved' } });

    const outcome = await settle(sell, bot);

    expect(outcome).toBe('waiting');
    expect(await stateOf(buy._id)).toBe('approved');
    expect(await stateOf(sell._id)).toBe('waiting');
  });

  it('does not touch another bot: each has its own proposal for the same signal', async () => {
    const { bot, signalAt, strategy } = await scene();
    const other = await seedBot({
      userId: (await seedUser())._id,
      strategyId: strategy._id,
      mode: 'manual',
      createdAt: new Date(BASE.getTime() - 3_600_000),
    });
    const otherBot: EligibleConnection = {
      connectionId: other._id,
      userId: other.userId,
      exchange: other.account.exchange,
      network: other.account.network,
      exchangeUid: other.account.exchangeUid,
      accountLabel: other.account.label,
      mode: 'manual',
    };
    const buy = await signalAt(0, 'buy');
    const sell = await signalAt(5, 'sell');
    await settle(buy, bot);
    await settle(buy, otherBot);

    await settle(sell, bot);

    expect(await waitingCount(bot.connectionId)).toBe(0);
    expect(await waitingCount(otherBot.connectionId)).toBe(1);
  });
});

describe('settleProposal - after a run that was cut off, and when it races', () => {
  it('finishes a same-side replacement cut off after the old one was closed', async () => {
    const { bot, signalAt } = await scene();
    const first = await signalAt(0, 'buy');
    const second = await signalAt(5, 'buy');
    await settle(first, bot);
    // The first run closed the old proposal and died before it wrote the new one.
    await ProposalModel.updateOne(
      { signalId: first._id },
      { $set: { state: 'replaced', closedBy: second._id, decidedAt: NOW } },
    );

    const outcome = await settle(second, bot);

    expect(outcome).toBe('waiting');
    expect(await stateOf(second._id)).toBe('waiting');
    expect(await waitingCount(bot.connectionId)).toBe(1);
  });

  it('finishes a cancel-out cut off after the old one was closed: the new one ends cancelled out too, and nothing waits', async () => {
    const { bot, signalAt } = await scene();
    const buy = await signalAt(0, 'buy');
    const sell = await signalAt(5, 'sell');
    await settle(buy, bot);
    await ProposalModel.updateOne(
      { signalId: buy._id },
      { $set: { state: 'cancelled_out', closedBy: sell._id, decidedAt: NOW } },
    );

    const outcome = await settle(sell, bot);

    expect(outcome).toBe('cancelled_out');
    expect(await stateOf(sell._id)).toBe('cancelled_out');
    expect(await waitingCount(bot.connectionId)).toBe(0);
  });

  it('decides again when the waiting proposal was approved while it was being closed: the new one then waits', async () => {
    const { bot, signalAt } = await scene();
    const buy = await signalAt(0, 'buy');
    const sell = await signalAt(5, 'sell');
    await settle(buy, bot);
    const original = ProposalModel.updateOne.bind(ProposalModel);
    // The person approves at the very moment the settle tries to close the proposal.
    vi.spyOn(ProposalModel, 'updateOne').mockImplementationOnce(((...args: unknown[]) => {
      return original({ signalId: buy._id }, { $set: { state: 'approved' } }).then(() =>
        (original as (...a: unknown[]) => unknown)(...args),
      );
    }) as never);

    const outcome = await settle(sell, bot);
    vi.restoreAllMocks();

    expect(outcome).toBe('waiting');
    expect(await stateOf(buy._id)).toBe('approved');
    expect(await stateOf(sell._id)).toBe('waiting');
  });

  it('decides again when the bot gained a waiting proposal between the read and the write (the one-waiting index)', async () => {
    const { bot, signalAt } = await scene();
    const first = await signalAt(0, 'buy');
    const second = await signalAt(5, 'buy');
    await settle(first, bot);
    const realFindOne = ProposalModel.findOne.bind(ProposalModel);
    let blinded = false;
    // The first look for the waiting proposal sees nothing, as if the other writer's proposal had not landed yet.
    vi.spyOn(ProposalModel, 'findOne').mockImplementation(((filter: Record<string, unknown>) => {
      if (!blinded && filter['state'] === 'waiting' && !('closedBy' in filter)) {
        blinded = true;
        return { lean: async () => null };
      }
      return realFindOne(filter as never);
    }) as never);

    const outcome = await settle(second, bot);
    vi.restoreAllMocks();

    expect(outcome).toBe('replaced_older');
    expect(await stateOf(first._id)).toBe('replaced');
    expect(await stateOf(second._id)).toBe('waiting');
    expect(await waitingCount(bot.connectionId)).toBe(1);
  });

  it('records an OLDER signal that arrives after a newer proposal as replaced, and changes nothing else', async () => {
    const { bot, signalAt } = await scene();
    const older = await signalAt(0, 'sell');
    const newer = await signalAt(5, 'buy');
    await settle(newer, bot);

    const outcome = await settle(older, bot);

    expect(outcome).toBe('late');
    expect(await stateOf(older._id)).toBe('replaced');
    expect(await stateOf(newer._id)).toBe('waiting');
    expect(await waitingCount(bot.connectionId)).toBe(1);
  });
});
