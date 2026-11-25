import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import {
  exchangeIdSchema,
  exchangeNetworkSchema,
  orderSideSchema,
  proposalStateSchema,
} from '@app/shared';

/**
 * What a MANUAL bot gets for a signal instead of an order: the owner approves or skips it (docs/engine.md, "Manual mode").
 *
 * The row keeps what an order needs later (the strategy, the symbol, the side, the account as it was), so approving it never has to
 * read the signal again and the history reads right after the signal or the account is gone. It holds no size: an order is always the
 * whole balance. The price is the alert's own, a decimal string, and the fill may differ.
 */
const proposalSchema = new Schema(
  {
    signalId: { type: Types.ObjectId, ref: 'Signal', required: true },
    connectionId: { type: Types.ObjectId, ref: 'Connection', required: true },
    userId: { type: Types.ObjectId, ref: 'User', required: true },

    /** The strategy the signal belongs to (`Signal.botId`). */
    strategyId: { type: Types.ObjectId, ref: 'Bot', required: true },

    exchange: { type: String, required: true, enum: exchangeIdSchema.options },
    symbol: { type: String, required: true, uppercase: true, trim: true, maxlength: 20 },
    side: { type: String, required: true, enum: orderSideSchema.options },
    /** The alert's price as it was written (`Signal.price`): a decimal string, never a number. */
    price: { type: String, required: true, maxlength: 32 },

    /**
     * The account the proposal was made for, as it was (the same two values an order keeps): the worker sends an approved order only
     * while the bot is still on it, and the proposal is closed when the bot moves.
     */
    accountExchangeUid: { type: String, required: true, maxlength: 64 },
    accountLabel: { type: String, required: true, maxlength: 80 },
    /** The market the account is on, as it was: part of the account's identity, and the order made from an approval carries it on. No default (see `Order.network`). */
    network: { type: String, required: true, enum: exchangeNetworkSchema.options },

    /** When the alert came. The warning and the cap are counted from it, and a bot's orders run in the order of it. */
    signalReceivedAt: { type: Date, required: true },
    /** From this moment the proposal carries the price warning (`PROPOSAL_WARN_AFTER_MS`). Stored, so a changed constant never moves a proposal already made. */
    warnAt: { type: Date, required: true },
    /** After this moment it expires (`PROPOSAL_EXPIRES_AFTER_MS`). */
    expiresAt: { type: Date, required: true },

    state: { type: String, required: true, enum: proposalStateSchema.options, default: 'waiting' },

    /**
     * The signal that closed it, for `replaced` and `cancelled_out`: written in the SAME update as the state, so a fan-out that is run again
     * after a crash can tell which way the newer proposal of that signal must end.
     */
    closedBy: { type: Types.ObjectId, ref: 'Signal' },
    /** When it was decided or closed, by the person or by the system. Absent while it waits. */
    decidedAt: { type: Date },
    /** Set when the order of an `approved` proposal was written: an approved proposal without it is finished by the worker. */
    orderWrittenAt: { type: Date },
  },
  { timestamps: true },
);

/** A signal makes at most one proposal per bot: a fan-out that runs twice writes nothing twice. */
proposalSchema.index({ signalId: 1, connectionId: 1 }, { unique: true });

/**
 * THE rule that a bot has at most one waiting proposal, whatever the code does: the replacement of an older proposal and the writing of the
 * newer one can never both leave `waiting` rows behind. A second `waiting` row fails on this index instead.
 */
proposalSchema.index(
  { connectionId: 1, state: 1 },
  {
    unique: true,
    partialFilterExpression: { state: 'waiting' },
    name: 'one_waiting_proposal_per_connection',
  },
);

/** The worker's scans: waiting proposals by the time they expire, and the person's own list. */
proposalSchema.index({ state: 1, expiresAt: 1 });
proposalSchema.index({ userId: 1, state: 1, createdAt: -1 });
/** The last decision of one bot (`GET /api/proposals/last`): its newest closed proposal. */
proposalSchema.index({ connectionId: 1, decidedAt: -1 });

/** The step that finishes an approval whose order was never written. */
proposalSchema.index({ state: 1, orderWrittenAt: 1 });

export type Proposal = InferSchemaType<typeof proposalSchema>;
export const ProposalModel: Model<Proposal> = model<Proposal>('Proposal', proposalSchema);
