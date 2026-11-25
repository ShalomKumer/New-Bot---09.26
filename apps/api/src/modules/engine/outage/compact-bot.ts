import type { Types } from 'mongoose';
import type { OrderSide, ProposalState } from '@app/shared';
import { OrderModel, ProposalModel } from '../../../platform/db/models.js';
import type { Logger } from '../../../platform/logger.js';

/** Why a waiting action is closed by a newer one. */
type CloseReason = Extract<ProposalState, 'cancelled_out' | 'replaced'>;

/** Something of a bot that has not happened yet: an order that was not sent (waiting to be sent, or for its owner) or a waiting proposal. */
interface OpenAction {
  readonly id: Types.ObjectId;
  readonly side: OrderSide;
  readonly signalId: Types.ObjectId;
  readonly signalReceivedAt: Date;
  /** True for an order that waits for its owner. */
  readonly held: boolean;
  /** Closes it in ONE guarded update; false when it was moved meanwhile. */
  readonly close: (reason: CloseReason, by: Types.ObjectId, now: Date) => Promise<boolean>;
}

/** The bot's orders that were not sent. A `submitted` order may exist on the exchange and is never touched here. */
const openOrdersOf = async (connectionId: Types.ObjectId): Promise<OpenAction[]> => {
  const orders = await OrderModel.find({ connectionId, status: { $in: ['pending', 'held'] } })
    .select('side signalId signalReceivedAt status attempts')
    .lean();
  return orders.map((order) => ({
    id: order._id,
    side: order.side as OrderSide,
    signalId: order.signalId,
    signalReceivedAt: order.signalReceivedAt,
    held: order.status === 'held',
    close: async (reason, by, now) => {
      // The state it was read in: an order another worker has since sent (or moved) is not touched.
      const result = await OrderModel.updateOne(
        { _id: order._id, status: order.status, attempts: order.attempts },
        {
          $set: { status: 'skipped', skipReason: reason, closedBy: by, completedAt: now },
          $unset: { nextAttemptAt: 1 },
        },
      );
      return result.modifiedCount === 1;
    },
  }));
};

/** The bot's waiting proposal, if it has one. */
const waitingProposalsOf = async (connectionId: Types.ObjectId): Promise<OpenAction[]> => {
  const proposals = await ProposalModel.find({ connectionId, state: 'waiting' })
    .select('side signalId signalReceivedAt')
    .lean();
  return proposals.map((proposal) => ({
    id: proposal._id,
    side: proposal.side as OrderSide,
    signalId: proposal.signalId,
    signalReceivedAt: proposal.signalReceivedAt,
    held: false,
    close: async (reason, by, now) => {
      const result = await ProposalModel.updateOne(
        { _id: proposal._id, state: 'waiting' },
        { $set: { state: reason, closedBy: by, decidedAt: now } },
      );
      return result.modifiedCount === 1;
    },
  }));
};

/** The order of the signals: by when they were received, ties by id - the order a bot's orders run in. */
const bySignal = (a: OpenAction, b: OpenAction): number =>
  a.signalReceivedAt.getTime() - b.signalReceivedAt.getTime() ||
  a.signalId.toString().localeCompare(b.signalId.toString());

/**
 * Whether a bot has anything to settle before an order of it goes out: an order that waits for its owner, or an open order whose signal already
 * cancelled out another (a pair cut off half way). It reads orders only, so in normal operation sending an order depends on nothing else.
 */
export const needsSettling = async (connectionId: Types.ObjectId): Promise<boolean> => {
  const open = await OrderModel.find({ connectionId, status: { $in: ['pending', 'held'] } })
    .select('signalId status')
    .lean();
  if (open.some((order) => order.status === 'held')) return true;
  if (open.length === 0) return false;
  return (
    (await OrderModel.exists({
      connectionId,
      closedBy: { $in: open.map((order) => order.signalId) },
      skipReason: 'cancelled_out',
    })) !== null
  );
};

/**
 * What a bot still has to do, brought up to date by the alerts that came while it waited (the user's rule of 2026-11-25): an alert of the OTHER
 * side deletes both actions - neither is traded - and one of the SAME side takes the older one's place.
 *
 * It applies only while an action waits: for its owner (`held`), or because its market does not answer. In normal operation nothing is closed:
 * a buy and the sell after it both run, in order.
 *
 * Crash safety: a pair is closed OLDER first, and the older records the signal that closed it (`closedBy`). So before anything else, every open
 * action whose signal cancelled out an order is closed too - a pair cut off half way is finished, and the survivor of it never trades alone.
 * Every close is one update guarded by the state that was read; a close that did not land stops the walk, and the next run decides again.
 */
export const compactBot = async ({
  connectionId,
  marketAnswers,
  now,
  logger,
}: {
  connectionId: Types.ObjectId;
  /** Whether the bot's market answers now. */
  marketAnswers: boolean;
  now: Date;
  logger?: Logger | undefined;
}): Promise<void> => {
  const open = [
    ...(await openOrdersOf(connectionId)),
    ...(await waitingProposalsOf(connectionId)),
  ].sort(bySignal);

  /** Closes an action and says so; false when it moved meanwhile. */
  const close = async (action: OpenAction, reason: CloseReason, by: Types.ObjectId) => {
    const closed = await action.close(reason, by, now);
    if (closed) {
      logger?.info(
        { botId: connectionId.toString(), id: action.id.toString(), reason },
        'A waiting action was closed by a newer signal',
      );
    }
    return closed;
  };

  const left: OpenAction[] = [];
  for (const action of open) {
    const cancelled = await OrderModel.findOne({
      connectionId,
      closedBy: action.signalId,
      skipReason: 'cancelled_out',
    })
      .select('signalId')
      .lean();
    if (cancelled === null) left.push(action);
    else await close(action, 'cancelled_out', cancelled.signalId);
  }

  let current: OpenAction | null = null;
  for (const next of left) {
    if (current === null || (marketAnswers && !current.held && !next.held)) {
      current = next;
      continue;
    }
    if (current.side !== next.side) {
      if (!(await close(current, 'cancelled_out', next.signalId))) return;
      await close(next, 'cancelled_out', current.signalId);
      current = null;
    } else {
      if (!(await close(current, 'replaced', next.signalId))) return;
      current = next;
    }
  }
};
