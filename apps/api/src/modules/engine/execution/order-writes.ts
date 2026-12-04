import type { Types } from 'mongoose';
import type { FailureKind, HeldReason, OrderSkipReason, OrderStatus } from '@app/shared';
import type { PlacedOrder } from '../../../exchanges/exchange-order.types.js';
import { OrderModel } from '../../../platform/db/models.js';
import { isZero } from '../../../platform/money/decimal.js';

/**
 * Every change to an order, each one a write BY ID AND BY THE EXACT STATE THE WORKER BELIEVES IT IS IN - never an upsert. The state is the
 * status, the count of sends, and - for an order that was sent - the time of the last send (`guard`). So an order that was erased with its
 * account stays erased, an order another worker already moved is not moved twice, and a worker that stalled past its lock cannot move the
 * order into the state a NEWER send of the same order is in: its filter names the send it knows about. A false answer ("not written") is the
 * worker's cue to stop and send nothing more.
 */
type Unfinished = 'pending' | 'submitted';

/** The states an order can be ended from: the two unfinished ones, and `held` (it waits for its owner). */
type Open = Unfinished | 'held';

/** An order as the worker knows it: enough to name the exact state it read. */
interface OrderRef {
  readonly _id: Types.ObjectId;
  readonly attempts: number;
  /** The time of the last send; set once the order was sent, and part of the state of a `submitted` order. */
  readonly submittedAt?: Date | null | undefined;
}

/** The filter that matches the order only while it is still in the state the worker read: its status, its count of sends and, when sent, the time of the send. */
const guard = (order: OrderRef, status: Open) => ({
  _id: order._id,
  status,
  attempts: order.attempts,
  ...(status === 'submitted' && order.submittedAt !== undefined && order.submittedAt !== null
    ? { submittedAt: order.submittedAt }
    : {}),
});

/** A write that matched nothing: the order was moved or erased since it was read. */
const wrote = (result: { modifiedCount: number }): boolean => result.modifiedCount === 1;

/** Whether a write failed on a unique index (here: a second `submitted` order for one bot). */
const isDuplicateKey = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000;

/** What the order asked for, written with the intent to send it. */
export type RequestedAmount = { requestedQuoteQuantity: string } | { requestedQuantity: string };

/** The two coins of the symbol, as the exchange's rules name them: written on the order with its intent (docs/engine.md, ADR-12). */
export interface SymbolAssets {
  readonly baseAsset: string;
  readonly quoteAsset: string;
}

/**
 * The INTENT: written before the exchange is called. From here the order MAY EXIST on the exchange, and only the exchange's own answer
 * moves it on (docs/engine.md, ADR-5). `lost`: it was not `pending` any more, so nothing may be sent. `conflict`: the bot already has an
 * order in flight - the unique index refused - so nothing may be sent either. The coins of the symbol are written in the same update, so an
 * order that may have traded always says which coins.
 */
export const writeIntent = async ({
  order,
  now,
  requested,
  assets,
}: {
  order: OrderRef;
  now: Date;
  requested: RequestedAmount;
  assets: SymbolAssets;
}): Promise<'written' | 'lost' | 'conflict'> => {
  try {
    const result = await OrderModel.updateOne(guard(order, 'pending'), {
      $set: {
        status: 'submitted',
        submittedAt: now,
        baseAsset: assets.baseAsset,
        quoteAsset: assets.quoteAsset,
        ...requested,
      },
      $inc: { attempts: 1 },
      // A new send starts afresh: what it waited through before says nothing about this one.
      $unset: {
        nextAttemptAt: 1,
        unconfirmedFrom: 1,
        outageStartedAt: 1,
        outageWentDown: 1,
        outageUnwatched: 1,
      },
    });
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
  wrote(await OrderModel.updateOne(guard(order, status), { $set: { nextAttemptAt: at } }));

/**
 * The exchange has no such order, and enough time has passed to be sure it will not appear (or it refused it): back to `pending`, so the
 * order can be sent again - at `at`, or now. The one way a `submitted` order goes back, and only on proof.
 */
export const returnToPending = async (order: OrderRef, at?: Date): Promise<boolean> =>
  wrote(
    await OrderModel.updateOne(
      guard(order, 'submitted'),
      at === undefined
        ? { $set: { status: 'pending' }, $unset: { nextAttemptAt: 1 } }
        : { $set: { status: 'pending', nextAttemptAt: at } },
    ),
  );

/** How an order ends without the exchange's reply: the status, and our own words for why (never the exchange's text). */
export type Ending =
  | { status: 'skipped'; skipReason: OrderSkipReason; closedBy?: Types.ObjectId }
  | { status: 'failed' | 'rejected'; failureKind: FailureKind; error?: string }
  | { status: 'unconfirmed'; error: string };

/**
 * Hands an order from `from` to its owner: `held`, which the worker never reads again, with the reason written in the same update. What it
 * waited through is over - a renewal starts afresh, and must not be judged by it again.
 */
const holdFrom = async (
  order: OrderRef,
  from: Unfinished,
  reason: HeldReason,
  now: Date,
): Promise<boolean> =>
  wrote(
    await OrderModel.updateOne(guard(order, from), {
      $set: { status: 'held', heldAt: now, heldReason: reason },
      $unset: {
        nextAttemptAt: 1,
        releasedAt: 1,
        unconfirmedFrom: 1,
        outageStartedAt: 1,
        outageWentDown: 1,
        outageUnwatched: 1,
      },
    }),
  );

/**
 * Hands an order that was never sent to its owner because of an exchange that did not answer: only from `pending` - an order that may exist
 * on the exchange is asked about, never put aside (docs/engine.md, ADR-7). The reason is one of the four of the outage, never the key's.
 */
export const holdPendingOrder = async (
  order: OrderRef,
  reason: Exclude<HeldReason, 'key_rejected'>,
  now: Date,
): Promise<boolean> => holdFrom(order, 'pending', reason, now);

/**
 * Hands an order the exchange REFUSED because of the bot's key to its owner (docs/engine.md, ADR-10): from `pending` (the key was refused
 * before anything was sent) or from `submitted` (it was sent and refused, which proves no order exists). The one way a sent order is held, and
 * the one place the reason `key_rejected` is written.
 */
export const holdRefusedOrder = async (
  order: OrderRef,
  from: Unfinished,
  now: Date,
): Promise<boolean> => holdFrom(order, from, 'key_rejected', now);

/** Ends an order that was in state `from`. */
export const endOrder = async (
  order: OrderRef,
  from: Open,
  ending: Ending,
  now: Date,
): Promise<boolean> =>
  wrote(
    await OrderModel.updateOne(guard(order, from), {
      $set: { ...ending, completedAt: now },
      $unset: { nextAttemptAt: 1 },
    }),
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
    await OrderModel.updateOne(guard(order, 'submitted'), {
      $set: {
        status,
        exchangeOrderId: placed.exchangeOrderId,
        executedQuantity: placed.executedQuantity,
        executedQuoteQuantity: placed.executedQuoteAmount,
        ...(placed.averagePrice !== null ? { averagePrice: placed.averagePrice } : {}),
        ...(firstCommission !== undefined
          ? {
              commission: { amount: firstCommission.amount, asset: firstCommission.asset },
              commissions: placed.commissions.map(({ amount, asset }) => ({ amount, asset })),
            }
          : {}),
        ...(status === 'rejected' ? { failureKind: 'unknown', error: 'closed_unfilled' } : {}),
        exchangeResponse: placed,
        completedAt: now,
      },
      $unset: { nextAttemptAt: 1 },
    }),
  );
};
