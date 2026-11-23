import type { Types } from 'mongoose';
import type { FailureKind, OrderSkipReason, OrderStatus } from '@app/shared';
import type { PlacedOrder } from '../../../exchanges/exchange-order.types.js';
import { OrderModel } from '../../../platform/db/models.js';
import { isZero } from '../../../platform/money/decimal.js';

/**
 * Every change to an order, each one a write BY ID AND BY THE STATE THE WORKER BELIEVES IT IS IN - never an upsert. So an order that was
 * erased with its account stays erased, an order another worker already moved is not moved twice, and a false answer ("not written") is
 * the worker's cue to stop and send nothing more.
 */
type Unfinished = 'pending' | 'submitted';

interface OrderRef {
  readonly _id: Types.ObjectId;
}

/** A write that matched nothing: the order was moved or erased since it was read. */
const wrote = (result: { modifiedCount: number }): boolean => result.modifiedCount === 1;

/** Whether a write failed on a unique index (here: a second `submitted` order for one bot). */
const isDuplicateKey = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000;

/** What the order asked for, written with the intent to send it. */
export type RequestedAmount = { requestedQuoteQuantity: string } | { requestedQuantity: string };

/**
 * The INTENT: written before the exchange is called. From here the order MAY EXIST on the exchange, and only the exchange's own answer
 * moves it on (docs/engine.md, ADR-5). `lost`: it was not `pending` any more, so nothing may be sent. `conflict`: the bot already has an
 * order in flight - the unique index refused - so nothing may be sent either.
 */
export const writeIntent = async ({
  order,
  now,
  requested,
}: {
  order: OrderRef;
  now: Date;
  requested: RequestedAmount;
}): Promise<'written' | 'lost' | 'conflict'> => {
  try {
    const result = await OrderModel.updateOne(
      { _id: order._id, status: 'pending' },
      {
        $set: { status: 'submitted', submittedAt: now, ...requested },
        $inc: { attempts: 1 },
        $unset: { nextAttemptAt: 1 },
      },
    );
    return wrote(result) ? 'written' : 'lost';
  } catch (error) {
    if (isDuplicateKey(error)) return 'conflict';
    throw error;
  }
};

/** Looks at the order again no sooner than `at`. */
export const rescheduleOrder = async (
  order: OrderRef,
  status: Unfinished,
  at: Date,
): Promise<boolean> =>
  wrote(await OrderModel.updateOne({ _id: order._id, status }, { $set: { nextAttemptAt: at } }));

/**
 * The exchange has no such order, and enough time has passed to be sure it will not appear (or it refused it): back to `pending`, so the
 * order can be sent again - at `at`, or now. The one way a `submitted` order goes back, and only on proof.
 */
export const returnToPending = async (order: OrderRef, at?: Date): Promise<boolean> =>
  wrote(
    await OrderModel.updateOne(
      { _id: order._id, status: 'submitted' },
      at === undefined
        ? { $set: { status: 'pending' }, $unset: { nextAttemptAt: 1 } }
        : { $set: { status: 'pending', nextAttemptAt: at } },
    ),
  );

/** How an order ends without the exchange's reply: the status, and our own words for why (never the exchange's text). */
export type Ending =
  | { status: 'skipped'; skipReason: OrderSkipReason }
  | { status: 'failed' | 'rejected'; failureKind: FailureKind; error?: string }
  | { status: 'unconfirmed'; error: string };

/** Ends an order that was in state `from`. */
export const endOrder = async (
  order: OrderRef,
  from: Unfinished,
  ending: Ending,
  now: Date,
): Promise<boolean> =>
  wrote(
    await OrderModel.updateOne(
      { _id: order._id, status: from },
      { $set: { ...ending, completedAt: now }, $unset: { nextAttemptAt: 1 } },
    ),
  );

/** The final state an order of the exchange's reply gets: filled, partly filled, or - closed with nothing - rejected. */
export const statusOfPlaced = (placed: PlacedOrder): OrderStatus | null => {
  if (placed.state === 'filled') return 'filled';
  if (placed.state === 'closed') {
    return isZero(placed.executedQuantity) ? 'rejected' : 'partially_filled';
  }
  // `open` or `partially_filled` on the exchange: not over yet.
  return null;
};

/**
 * Records what the exchange says happened, for an order that was `submitted`: how much traded and at what price, the commission, and our
 * parsed copy of the reply (not the exchange's text). Only a final state is written here (`statusOfPlaced`); an open order is asked about again.
 */
export const settleOrder = async (
  order: OrderRef,
  placed: PlacedOrder,
  status: OrderStatus,
  now: Date,
): Promise<boolean> => {
  const firstCommission = placed.commissions[0];
  return wrote(
    await OrderModel.updateOne(
      { _id: order._id, status: 'submitted' },
      {
        $set: {
          status,
          exchangeOrderId: placed.exchangeOrderId,
          executedQuantity: placed.executedQuantity,
          executedQuoteQuantity: placed.executedQuoteAmount,
          ...(placed.averagePrice !== null ? { averagePrice: placed.averagePrice } : {}),
          ...(firstCommission !== undefined
            ? { commission: { amount: firstCommission.amount, asset: firstCommission.asset } }
            : {}),
          ...(status === 'rejected' ? { failureKind: 'unknown', error: 'closed_unfilled' } : {}),
          exchangeResponse: placed,
          completedAt: now,
        },
        $unset: { nextAttemptAt: 1 },
      },
    ),
  );
};
