import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import {
  exchangeIdSchema,
  failureKindSchema,
  orderSideSchema,
  orderStatusSchema,
  orderTypeSchema,
} from '@app/shared';

/**
 * One subscriber's execution of one signal - the record of real money moving.
 *
 * Amounts are stored as strings, not numbers. Exchange quantities carry more
 * precision than a JavaScript float can hold exactly, and silently rounding a
 * quantity is how an order gets rejected or fills for the wrong size.
 */
const orderSchema = new Schema(
  {
    signalId: { type: Types.ObjectId, ref: 'Signal', required: true },
    connectionId: { type: Types.ObjectId, ref: 'Connection', required: true, index: true },
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },

    exchange: { type: String, required: true, enum: exchangeIdSchema.options },
    symbol: { type: String, required: true, uppercase: true, trim: true, maxlength: 20 },
    side: { type: String, required: true, enum: orderSideSchema.options },
    type: { type: String, required: true, enum: orderTypeSchema.options, default: 'market' },

    /**
     * Our own deterministic id (`clientOrderIdFor`: a hash of signal + connection, 32 characters), sent to the
     * exchange so that a lost reply can be answered by asking for this id. It is NOT a duplicate guard on the exchange's
     * side: Binance keeps it unique only among OPEN orders, and a market order is never open for long, so a resend of a
     * filled order can place a second one. Only the question to the exchange before any resend stops that (docs/engine.md, ADR-4).
     * 36 is the longest id Binance takes.
     */
    clientOrderId: { type: String, required: true, unique: true, maxlength: 36 },

    /** What we asked for. A buy sets quote qty (spend N USDT); a sell sets base qty. */
    requestedQuantity: { type: String },
    requestedQuoteQuantity: { type: String },

    /** What actually happened, as reported by the exchange. */
    executedQuantity: { type: String },
    executedQuoteQuantity: { type: String },
    averagePrice: { type: String },

    status: { type: String, required: true, enum: orderStatusSchema.options, default: 'pending' },
    failureKind: { type: String, enum: failureKindSchema.options },
    error: { type: String, maxlength: 2000 },
    attempts: { type: Number, required: true, default: 0, min: 0 },

    exchangeOrderId: { type: String, maxlength: 100 },
    commission: {
      amount: { type: String },
      asset: { type: String, maxlength: 20 },
    },

    /** The exchange's full response, for reconciliation and disputes. */
    exchangeResponse: { type: Schema.Types.Mixed, select: false },

    submittedAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true },
);

/**
 * A signal may produce at most one order per connection. This is the database-
 * level guarantee that a replayed or retried fan-out cannot trade twice for the
 * same person on the same signal.
 */
orderSchema.index({ signalId: 1, connectionId: 1 }, { unique: true });

/** History views: a user's orders, newest first. */
orderSchema.index({ userId: 1, createdAt: -1 });

/** The admin's failed-order queue. */
orderSchema.index({ status: 1, createdAt: -1 });

export type Order = InferSchemaType<typeof orderSchema>;
export const OrderModel: Model<Order> = model<Order>('Order', orderSchema);
