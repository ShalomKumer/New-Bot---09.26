import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { signalActionSchema, signalStatusSchema } from '@app/shared';

/**
 * One inbound alert from TradingView, and its processing state.
 *
 * The document IS the queue: the worker claims a signal by moving it from
 * `pending` to `processing` in a single atomic update. That is what makes a
 * crash survivable - nothing is held only in memory.
 */
const signalSchema = new Schema(
  {
    botId: { type: Types.ObjectId, ref: 'Bot', required: true },

    action: { type: String, required: true, enum: signalActionSchema.options },
    symbol: { type: String, required: true, uppercase: true, trim: true, maxlength: 20 },

    /**
     * The alert's price as TradingView wrote it: a decimal string above zero, never a number (money is a string
     * end to end). A manual bot's proposal shows it, and says the fill may differ.
     */
    price: {
      type: String,
      required: true,
      match: /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/,
      maxlength: 32,
    },

    /**
     * Stable fingerprint of the inbound alert (bot + action + the alert's own
     * timestamp/id). Unique, so TradingView retrying its webhook - or an
     * attacker replaying a captured one - creates no second signal.
     */
    dedupeKey: { type: String, required: true, unique: true, maxlength: 200 },

    status: {
      type: String,
      required: true,
      enum: signalStatusSchema.options,
      default: 'pending',
    },

    /** Whatever TradingView sent, kept verbatim for debugging and disputes. */
    rawPayload: { type: Schema.Types.Mixed },

    receivedAt: { type: Date, required: true, default: Date.now },
    processedAt: { type: Date },

    /**
     * The earliest the signal is claimed again, set when it was put back to wait for an earlier signal of its strategy
     * (`engine/fan-out/requeue-signal.ts`). Absent means now. Internal scheduling: the claim skips a signal until then.
     */
    nextClaimAt: { type: Date },

    /** How many times the worker has claimed this signal. Caps runaway retries. */
    attempts: { type: Number, required: true, default: 0, min: 0 },
    /** Set when claimed; the reaper uses it to spot a worker that died mid-run. */
    lockedAt: { type: Date },
    lockedBy: { type: String, maxlength: 100 },

    error: { type: String, maxlength: 2000 },
  },
  { timestamps: true },
);

/**
 * The worker's claim query: oldest pending signal for a given bot.
 * Signals for one bot are processed strictly in order, so a sell can never
 * overtake the buy it is closing.
 */
signalSchema.index({ status: 1, botId: 1, receivedAt: 1 });

/**
 * A strategy's history, newest first and by page (`modules/strategy-signals`): its signals by the moment they arrived, the id breaking a tie.
 * Not unique: a missing one makes the history slow and nothing unsafe (the deploy step `db:indexes` builds it, and production refuses to start without it).
 */
signalSchema.index({ botId: 1, receivedAt: -1, _id: -1 });

/** The reaper's query: signals stuck in `processing` past the lock timeout. */
signalSchema.index({ status: 1, lockedAt: 1 });

export type Signal = InferSchemaType<typeof signalSchema>;
export const SignalModel: Model<Signal> = model<Signal>('Signal', signalSchema);
