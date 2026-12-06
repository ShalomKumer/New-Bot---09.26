import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import {
  exchangeIdSchema,
  exchangeNetworkSchema,
  failureKindSchema,
  heldReasonSchema,
  orderSideSchema,
  orderSkipReasonSchema,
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

    /** The strategy the signal belongs to (`Signal.botId`): the worker runs an order only after every earlier signal of it is over. */
    strategyId: { type: Types.ObjectId, ref: 'Bot', required: true },

    /**
     * When the signal was received. A bot's orders run in THIS order (then by `_id`), never by when the order was made: an order made
     * late (a manual bot's approval) still goes after the signals that came before it, so a sell never overtakes the buy it closes.
     */
    signalReceivedAt: { type: Date, required: true },

    /** After this the order is not sent: its price may be far from the signal's (`ORDER_VALIDITY_MS`). It applies only to an order that was never sent. */
    notAfter: { type: Date, required: true },

    /** The earliest the worker works on this order again (a retry, or the pause before "the exchange has no such order" counts). Absent means now. */
    nextAttemptAt: { type: Date },

    /** Since when it waits for its owner (`held`): the moment its owner is due a notice that the action did not happen (docs/engine.md, ADR-7). */
    heldAt: { type: Date },
    /**
     * Why it waits for its owner (`heldReasonSchema`, docs/engine.md, ADR-10): written in the same update as the state, and cleared by a renewal.
     * Absent on a row held before the field existed: it is read as the exchange not answering. No index reads it.
     */
    heldReason: { type: String, enum: heldReasonSchema.options },
    /**
     * When its owner renewed it. Apart from `approvedAt` (a proposal approved), which also says the order was made for a MANUAL bot; either one
     * makes the order the owner's own decision.
     */
    resumedAt: { type: Date },
    /**
     * How many times THIS order's own step failed against the exchange (docs/engine.md, ADR-7). At `ORDER_MAX_EXCHANGE_FAILURES` it waits for its
     * owner; a renewal starts the count again.
     */
    exchangeFailures: { type: Number, min: 0 },
    /** The count of sends when its owner last renewed it: what `ORDER_MAX_SENDS` counts from. */
    attemptsAtRenewal: { type: Number, min: 0 },
    /**
     * Set on a SENT order when its market recovers: the series it waited through (when it began, whether it reached `down`, whether nobody watched
     * it). If the exchange then proves it has no such order, those facts decide what happens to it. A new send clears them.
     */
    outageStartedAt: { type: Date },
    outageWentDown: { type: Boolean },
    outageUnwatched: { type: Boolean },
    /** The signal that closed it while it waited (`cancelled_out`, `replaced`): written in the same update, so a close cut off half way is finished. */
    closedBy: { type: Types.ObjectId, ref: 'Signal' },
    /** The recovery of its market that released it to be sent, so one recovery deals with each waiting order once. */
    releasedAt: { type: Date },
    /** From when the "never confirmed" hour of a sent order counts, when its exchange was down: the hour is not spent while nothing can answer. */
    unconfirmedFrom: { type: Date },
    /** When a held order's bot was last checked: the check goes round the oldest first, so no held order is never looked at. */
    heldCheckedAt: { type: Date },

    /**
     * When the owner approved the proposal this order was made from. Absent for an automatic bot's order. The time between the signal
     * and the approval is this minus `signalReceivedAt`, and `notAfter` is counted from here, not from the signal.
     */
    approvedAt: { type: Date },

    /** Why an order that never ran was skipped. Set only with the status `skipped`. */
    skipReason: { type: String, enum: orderSkipReasonSchema.options },

    /**
     * The account the order was made for, as it was: the exchange's own id of it (the same value the bot's account holds, so it is
     * the person's own data like it: an access request gets it, no page shows it) and its label. The worker sends only while the bot
     * is still on that account, and the history reads right after the account is gone.
     */
    accountExchangeUid: { type: String, required: true, maxlength: 64 },
    accountLabel: { type: String, required: true, maxlength: 80 },

    /**
     * The market the account is on, copied from the bot like the account's id: the worker sends only to the adapter of THIS network, and
     * only while the bot is still on this network. No default - an order that was made without it is a bug, and a row from before the field
     * is given `testnet` by `db:indexes` (`backfill-network.ts`).
     */
    network: { type: String, required: true, enum: exchangeNetworkSchema.options },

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

    /**
     * The coin traded and the coin it was priced and paid in, as the exchange's own rules of the symbol name them, written with the send
     * (`writeIntent`) - never cut out of the symbol's text and never assumed to be USDT (docs/engine.md, ADR-12). The numbers of a bot read
     * them: an order without them (a row from before the fields) counts for nothing there. No index reads them.
     */
    baseAsset: { type: String, maxlength: 20 },
    quoteAsset: { type: String, maxlength: 20 },

    exchangeOrderId: { type: String, maxlength: 100 },
    /** The first commission of the fill; `commissions` holds all of them. */
    commission: {
      amount: { type: String },
      asset: { type: String, maxlength: 20 },
    },
    /**
     * Every commission of the fill, one entry per asset the exchange took it in (BNB, the base coin, the quote coin), as the exchange
     * reported it. Absent when none was reported or the order never filled. A bot's result is counted after them.
     */
    commissions: {
      type: [
        new Schema(
          {
            amount: { type: String, required: true },
            asset: { type: String, required: true, maxlength: 20 },
          },
          { _id: false },
        ),
      ],
      default: undefined,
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

/** The head of a bot's queue: its oldest unfinished order, in the order of the signals. */
orderSchema.index({ connectionId: 1, status: 1, signalReceivedAt: 1, signalId: 1 });

/** The worker's scan for an order that is due (`nextAttemptAt` absent or past) among the unfinished ones. */
orderSchema.index({ status: 1, nextAttemptAt: 1 });

/**
 * THE guarantee that a bot never has two orders in flight: at most one `submitted` order per bot, whatever the lock logic does. A second
 * write of `submitted` for the same bot fails on this index instead of sending two orders to one account.
 */
orderSchema.index(
  { connectionId: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'submitted' },
    name: 'one_submitted_order_per_connection',
  },
);

/** What waits on one market, in the order of the signals: what a recovery and a `down` market walk. */
orderSchema.index({ exchange: 1, network: 1, status: 1, signalReceivedAt: 1 });

/** The check of the held orders, the one looked at longest ago first. */
orderSchema.index({ status: 1, heldCheckedAt: 1 });

/** Whether a signal cancelled out an order of a bot: how a pair closed half way is finished. */
orderSchema.index({ connectionId: 1, closedBy: 1 });

/**
 * Which orders of a sub-account the bot already recorded the end of, by the exchange's own order number: what an order whose answer was lost is
 * told apart from its account's earlier trades by (docs/engine.md, ADR-9). A rare read, but it must not scan the collection.
 */
orderSchema.index({ accountExchangeUid: 1, exchangeOrderId: 1 });

/**
 * The numbers of a bot: its orders on one network, read in the order the engine runs them - `signalReceivedAt`, then `signalId` (docs/engine.md,
 * ADR-12) - so the replay is one walk of the index, not a sort of the collection.
 */
orderSchema.index({ connectionId: 1, network: 1, status: 1, signalReceivedAt: 1, signalId: 1 });

/**
 * The list of a bot's trades: its orders of every state, newest signal first, paged by a cursor of (`signalReceivedAt`, `_id`) - one walk of
 * this index and no sort of the collection. Not unique: it guards nothing, it only serves the read (`modules/bot-trades/`). Production builds
 * it with `pnpm db:indexes`, and the server refuses to start until it exists.
 */
orderSchema.index({ connectionId: 1, signalReceivedAt: -1, _id: -1 });

/** History views: a user's orders, newest first. */
orderSchema.index({ userId: 1, createdAt: -1 });

/** The admin's failed-order queue. */
orderSchema.index({ status: 1, createdAt: -1 });

export type Order = InferSchemaType<typeof orderSchema>;
export const OrderModel: Model<Order> = model<Order>('Order', orderSchema);
