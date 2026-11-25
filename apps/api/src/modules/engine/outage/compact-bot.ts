import type { Types } from 'mongoose';
import type { ExchangeId, ExchangeNetwork, OrderSide, ProposalState } from '@app/shared';
import { ConnectionModel, OrderModel, ProposalModel } from '../../../platform/db/models.js';
import type { Logger } from '../../../platform/logger.js';
import { earliestOpenSignal } from './newer-signals.js';

/** Why a waiting action is closed by a newer one. */
type CloseReason = Extract<ProposalState, 'cancelled_out' | 'replaced'>;

/** Something of a bot that has not happened yet: an order that was not sent (waiting to be sent, or for its owner) or a waiting proposal. */
interface OpenAction {
  readonly id: Types.ObjectId;
  readonly side: OrderSide;
  readonly strategyId: Types.ObjectId;
  readonly signalId: Types.ObjectId;
  readonly signalReceivedAt: Date;
  /** True for an order that waits for its owner. */
  readonly held: boolean;
  /** Closes it in ONE guarded update; false when it was moved meanwhile. */
  readonly close: (reason: CloseReason, by: Types.ObjectId, now: Date) => Promise<boolean>;
}

/** The account an action was made for: only what the bot's present account was made for is judged together. */
interface Account {
  readonly exchange: ExchangeId;
  readonly network: ExchangeNetwork;
  readonly accountExchangeUid: string;
}

/** The bot's orders that were not sent. A `submitted` order may exist on the exchange and is never touched here. */
const openOrdersOf = async (
  connectionId: Types.ObjectId,
  account: Account,
): Promise<OpenAction[]> => {
  const orders = await OrderModel.find({
    connectionId,
    status: { $in: ['pending', 'held'] },
    ...account,
  })
    .select('side strategyId signalId signalReceivedAt status attempts')
    .lean();
  return orders.map((order) => ({
    id: order._id,
    side: order.side as OrderSide,
    strategyId: order.strategyId,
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
const waitingProposalsOf = async (
  connectionId: Types.ObjectId,
  account: Account,
): Promise<OpenAction[]> => {
  const proposals = await ProposalModel.find({ connectionId, state: 'waiting', ...account })
    .select('side strategyId signalId signalReceivedAt')
    .lean();
  return proposals.map((proposal) => ({
    id: proposal._id,
    side: proposal.side as OrderSide,
    strategyId: proposal.strategyId,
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

/** The signal of the action that one of these signals cancelled out - an order or a proposal - or null. */
const cancelledBy = async (
  connectionId: Types.ObjectId,
  signalIds: readonly Types.ObjectId[],
): Promise<Types.ObjectId | null> => {
  const filter = { connectionId, closedBy: { $in: signalIds } };
  const order = await OrderModel.findOne({ ...filter, skipReason: 'cancelled_out' })
    .select('signalId')
    .lean();
  if (order !== null) return order.signalId;
  const proposal = await ProposalModel.findOne({ ...filter, state: 'cancelled_out' })
    .select('signalId')
    .lean();
  return proposal?.signalId ?? null;
};

/**
 * Whether a bot has anything to settle before an order of it goes out: an order that waits for its owner, or an open order whose signal already
 * cancelled out another action (a pair cut off half way). With no open order there is nothing to send, and nothing else is read.
 */
export const needsSettling = async (connectionId: Types.ObjectId): Promise<boolean> => {
  const open = await OrderModel.find({ connectionId, status: { $in: ['pending', 'held'] } })
    .select('signalId status')
    .lean();
  if (open.some((order) => order.status === 'held')) return true;
  if (open.length === 0) return false;
  return (
    (await cancelledBy(
      connectionId,
      open.map((order) => order.signalId),
    )) !== null
  );
};

/** The same, for a waiting proposal that is the survivor of a pair cut off half way. */
export const proposalNeedsSettling = async (connectionId: Types.ObjectId): Promise<boolean> => {
  // A bot has at most one waiting proposal (its unique index).
  const waiting = await ProposalModel.findOne({ connectionId, state: 'waiting' })
    .select('signalId')
    .lean();
  return waiting !== null && (await cancelledBy(connectionId, [waiting.signalId])) !== null;
};

/** The order of the signals: by when they were received, ties by id - the order a bot's orders run in. */
const bySignal = (a: OpenAction, b: OpenAction): number =>
  a.signalReceivedAt.getTime() - b.signalReceivedAt.getTime() ||
  a.signalId.toString().localeCompare(b.signalId.toString());

/** The actions that may be judged now: those before the earliest signal that is still being fanned out, whose own action may be missing. */
const judgeable = async (
  actions: readonly OpenAction[],
  fanningOut: Types.ObjectId | undefined,
): Promise<readonly OpenAction[]> => {
  const first = actions[0];
  if (first === undefined) return actions;
  const open = await earliestOpenSignal(first.strategyId, fanningOut);
  if (open === null) return actions;
  return actions.filter(
    (action) =>
      action.signalReceivedAt < open.receivedAt ||
      (action.signalReceivedAt.getTime() === open.receivedAt.getTime() &&
        action.signalId.toString() < open._id.toString()),
  );
};

/**
 * What a bot still has to do, brought up to date by the alerts that came while it waited (the user's rule of 2026-11-25): an alert of the OTHER
 * side deletes both actions - neither is traded - and one of the SAME side takes the older one's place.
 *
 * It applies only while an action waits: for its owner (`held`), or because its market does not answer. In normal operation nothing is closed:
 * a buy and the sell after it both run, in order. Only the actions of the bot's present account are judged (one made for an account it left
 * can never be sent, and must not cancel one that can), and only those before the earliest signal still being fanned out.
 *
 * Crash safety: a pair is closed OLDER first, and the older records the signal that closed it (`closedBy`). So before anything else, every open
 * action whose signal cancelled out another is closed too - a pair cut off half way is finished, and the survivor of it never trades alone.
 * Every close is one update guarded by the state that was read; a close that did not land stops the walk, and the next run decides again.
 */
export const compactBot = async ({
  connectionId,
  marketAnswers,
  now,
  logger,
  fanningOut,
}: {
  connectionId: Types.ObjectId;
  /** Whether the bot's market answers now. */
  marketAnswers: boolean;
  now: Date;
  logger?: Logger | undefined;
  /** The signal whose fan-out is making this call: its own action is written. */
  fanningOut?: Types.ObjectId | undefined;
}): Promise<void> => {
  const bot = await ConnectionModel.findById(connectionId)
    .select('account.exchange account.network account.exchangeUid')
    .lean();
  if (bot === null) return;
  const account = {
    exchange: bot.account.exchange as ExchangeId,
    network: bot.account.network as ExchangeNetwork,
    accountExchangeUid: bot.account.exchangeUid,
  };
  const open = [
    ...(await openOrdersOf(connectionId, account)),
    ...(await waitingProposalsOf(connectionId, account)),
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
    const other = await cancelledBy(connectionId, [action.signalId]);
    if (other === null) left.push(action);
    else await close(action, 'cancelled_out', other);
  }

  let current: OpenAction | null = null;
  for (const next of await judgeable(left, fanningOut)) {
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
