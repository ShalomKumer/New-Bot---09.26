import { describe, expect, it } from 'vitest';
import { ConnectionModel, OrderModel, ProposalModel } from '../../../platform/db/models.js';
import {
  seedBot,
  seedProposal,
  seedSignal,
  seedStrategy,
  seedUser,
} from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { clientOrderIdFor } from '../../orders/client-order-id.js';
import { writeOrderOfApproval } from '../../orders/order-from-proposal.js';
import { ORDER_VALIDITY_MS } from '../engine.constants.js';
import { finishApprovals } from './finish-approvals.js';

useMemoryMongo();

const SIGNAL_AT = new Date('2026-06-01T12:00:00Z');
// Approved 40 minutes after the alert: far past the 10 minutes an order made at the alert is good for.
const APPROVED_AT = new Date(SIGNAL_AT.getTime() + 40 * 60_000);
const NOW = new Date(APPROVED_AT.getTime() + 2_000);

/** A manual bot whose proposal was approved, with no order written yet. */
const approvedProposal = async (overrides: Record<string, unknown> = {}) => {
  const strategy = await seedStrategy();
  const user = await seedUser();
  const bot = await seedBot({ userId: user._id, strategyId: strategy._id, mode: 'manual' });
  const signal = await seedSignal(strategy._id, { receivedAt: SIGNAL_AT, action: 'sell' });
  const proposal = await seedProposal(bot, signal, {
    state: 'approved',
    decidedAt: APPROVED_AT,
    ...overrides,
  });
  return { strategy, user, bot, signal, proposal };
};

describe('writeOrderOfApproval', () => {
  it('writes one pending order with everything an order needs, good for the usual time from the APPROVAL', async () => {
    const { proposal, bot, signal, user, strategy } = await approvedProposal();

    await writeOrderOfApproval(
      { ...proposal.toObject(), decidedAt: APPROVED_AT, side: 'sell' },
      NOW,
    );

    const orders = await OrderModel.find({}).lean();
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      signalId: signal._id,
      connectionId: bot._id,
      userId: user._id,
      strategyId: strategy._id,
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'sell',
      type: 'market',
      status: 'pending',
      attempts: 0,
      clientOrderId: clientOrderIdFor(signal._id.toString(), bot._id.toString()),
      accountExchangeUid: proposal.accountExchangeUid,
      network: proposal.network,
      accountLabel: proposal.accountLabel,
    });
    expect(orders[0]?.approvedAt).toEqual(APPROVED_AT);
    // Queued by the signal's own time, never by the time of the approval: it cannot overtake an earlier signal's order.
    expect(orders[0]?.signalReceivedAt).toEqual(SIGNAL_AT);
    // Good from the approval, not from the alert: an approval 40 minutes in is not born stale.
    expect(orders[0]?.notAfter).toEqual(new Date(APPROVED_AT.getTime() + ORDER_VALIDITY_MS));
    expect(orders[0]!.notAfter.getTime()).toBeGreaterThan(NOW.getTime());
  });

  it('marks the proposal as done, once, and writes nothing twice when it runs again', async () => {
    const { proposal } = await approvedProposal();
    const input = { ...proposal.toObject(), decidedAt: APPROVED_AT };

    await writeOrderOfApproval(input, NOW);
    await writeOrderOfApproval(input, new Date(NOW.getTime() + 60_000));

    expect(await OrderModel.countDocuments()).toBe(1);
    expect((await ProposalModel.findById(proposal._id).lean())?.orderWrittenAt).toEqual(NOW);
  });

  it('takes an order that already exists for the signal and the bot as written, and only marks the proposal', async () => {
    const { proposal, bot, signal, user, strategy } = await approvedProposal();
    await OrderModel.create({
      signalId: signal._id,
      connectionId: bot._id,
      userId: user._id,
      strategyId: strategy._id,
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'sell',
      clientOrderId: clientOrderIdFor(signal._id.toString(), bot._id.toString()),
      signalReceivedAt: SIGNAL_AT,
      notAfter: new Date(APPROVED_AT.getTime() + ORDER_VALIDITY_MS),
      accountExchangeUid: proposal.accountExchangeUid,
      network: proposal.network,
      accountLabel: proposal.accountLabel,
      status: 'filled',
    });

    await writeOrderOfApproval({ ...proposal.toObject(), decidedAt: APPROVED_AT }, NOW);

    const orders = await OrderModel.find({}).lean();
    expect(orders).toHaveLength(1);
    expect(orders[0]?.status).toBe('filled');
    expect((await ProposalModel.findById(proposal._id).lean())?.orderWrittenAt).toEqual(NOW);
  });
});

describe('finishApprovals', () => {
  it('writes the order of an approval the request could not finish', async () => {
    const { proposal } = await approvedProposal();

    const finished = await finishApprovals({ now: () => NOW });

    expect(finished).toBe(1);
    expect(await OrderModel.countDocuments({ signalId: proposal.signalId })).toBe(1);
    expect((await ProposalModel.findById(proposal._id).lean())?.orderWrittenAt).toEqual(NOW);
  });

  it('does not look at an approval that is finished, or at a proposal that is not approved', async () => {
    await approvedProposal({ orderWrittenAt: APPROVED_AT });
    await approvedProposal({ state: 'waiting', decidedAt: undefined });
    await approvedProposal({ state: 'skipped' });

    const finished = await finishApprovals({ now: () => NOW });

    expect(finished).toBe(0);
    expect(await OrderModel.countDocuments()).toBe(0);
  });

  it('writes nothing for a bot that was deleted after the approval', async () => {
    const { bot } = await approvedProposal();
    await ConnectionModel.deleteOne({ _id: bot._id });

    await finishApprovals({ now: () => NOW });

    expect(await OrderModel.countDocuments()).toBe(0);
  });

  it('is safe to run again and again: one order', async () => {
    await approvedProposal();

    await finishApprovals({ now: () => NOW });
    await finishApprovals({ now: () => NOW });

    expect(await OrderModel.countDocuments()).toBe(1);
  });
});
