import type { Types } from 'mongoose';
import { OrderModel, ProposalModel } from '../../platform/db/models.js';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import { ORDER_VALIDITY_MS } from '../engine/engine.constants.js';
import { clientOrderIdFor } from './client-order-id.js';

/** What the order needs from an approved proposal: all of it is on the proposal itself, so the signal is never read again. */
export interface ApprovedProposal {
  readonly _id: Types.ObjectId;
  readonly signalId: Types.ObjectId;
  readonly connectionId: Types.ObjectId;
  readonly userId: Types.ObjectId;
  readonly strategyId: Types.ObjectId;
  readonly exchange: string;
  readonly network: string;
  readonly symbol: string;
  readonly side: 'buy' | 'sell';
  readonly signalReceivedAt: Date;
  readonly accountExchangeUid: string;
  readonly accountLabel: string;
  /** The moment of the approval, as the database wrote it when the proposal was claimed. */
  readonly decidedAt: Date;
}

/**
 * Writes the order of an approved proposal, under the same unique (signal, bot) index every order has, and marks the proposal as done.
 *
 * It is the ONE place an approval becomes an order, and it is safe to run again: the order is an upsert (`$setOnInsert`), so the request that
 * approved it and the worker that finishes an approval the request could not finish write one order between them. Its validity is counted from
 * the APPROVAL (`ORDER_VALIDITY_MS`), not from the signal - an approval half an hour after the alert would otherwise be born stale - and both
 * the validity and `approvedAt` come from the same value, the one the claim wrote. It is queued by the signal's own time like every order, so
 * it never overtakes an earlier signal's order.
 *
 * It never calls the exchange. The worker sends it with every guard an automatic order has (the lock, the account check, the intent first).
 */
export const writeOrderOfApproval = async (
  proposal: ApprovedProposal,
  now: Date,
): Promise<void> => {
  try {
    await OrderModel.updateOne(
      { signalId: proposal.signalId, connectionId: proposal.connectionId },
      {
        $setOnInsert: {
          userId: proposal.userId,
          strategyId: proposal.strategyId,
          exchange: proposal.exchange,
          network: proposal.network,
          symbol: proposal.symbol,
          side: proposal.side,
          type: 'market',
          clientOrderId: clientOrderIdFor(
            proposal.signalId.toString(),
            proposal.connectionId.toString(),
          ),
          status: 'pending',
          attempts: 0,
          signalReceivedAt: proposal.signalReceivedAt,
          notAfter: new Date(proposal.decidedAt.getTime() + ORDER_VALIDITY_MS),
          approvedAt: proposal.decidedAt,
          accountExchangeUid: proposal.accountExchangeUid,
          accountLabel: proposal.accountLabel,
        },
      },
      { upsert: true },
    );
  } catch (error) {
    // An order of this signal and bot is already there: that is the guarantee working, and the order is written.
    if (!isDuplicateKeyError(error)) throw error;
  }
  await ProposalModel.updateOne(
    { _id: proposal._id, state: 'approved', orderWrittenAt: { $exists: false } },
    { $set: { orderWrittenAt: now } },
  );
};
