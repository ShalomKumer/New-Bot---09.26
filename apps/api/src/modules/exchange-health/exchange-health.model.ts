import { model, Schema, type InferSchemaType, type Model } from 'mongoose';
import { exchangeIdSchema, exchangeNetworkSchema } from '@app/shared';

/**
 * Whether one exchange on one network answers (docs/engine.md, ADR-7). One row per market; a market with no row answers.
 * - `up`: orders go out;
 * - `retrying`: the first failure started a series of tries; nothing of this market is sent but the one check;
 * - `down`: the series failed ten times: the owners of what waits are due a notice, and it is checked every minute, then every five;
 * - `recovering`: it answered again, and every waiting order is being released or handed to its owner before anything is sent.
 *
 * The platform's own state: it holds nothing about a person.
 */
export const EXCHANGE_HEALTH_STATES = ['up', 'retrying', 'down', 'recovering'] as const;
export type ExchangeHealthState = (typeof EXCHANGE_HEALTH_STATES)[number];

const exchangeHealthSchema = new Schema(
  {
    exchange: { type: String, required: true, enum: exchangeIdSchema.options },
    network: { type: String, required: true, enum: exchangeNetworkSchema.options },
    state: { type: String, required: true, enum: EXCHANGE_HEALTH_STATES, default: 'up' },
    /** The failed tries of the series, the first failure included. */
    tries: { type: Number, required: true, default: 0, min: 0 },
    /** When the series started. Kept for a few minutes after the exchange answers again, so a series that comes back carries on. */
    startedAt: { type: Date },
    /** When the series reached ten failed tries. Absent while it has not. */
    downSince: { type: Date },
    /** When the next check is due, while `retrying` or `down`. */
    nextTryAt: { type: Date },
    /** A check of this series was long overdue (`UNWATCHED_AFTER_MS`): nobody watched the exchange for a while. */
    unwatched: { type: Boolean },
    /** When the exchange answered again and the waiting orders began to be dealt with; it names that one recovery. */
    recoveringSince: { type: Date },
    /** The last pass of a recovery over the waiting orders: a long silence means the worker was away. */
    lastRecoveryPassAt: { type: Date },
    recoveredAt: { type: Date },
  },
  { timestamps: true },
);

/** One row per market. */
exchangeHealthSchema.index({ exchange: 1, network: 1 }, { unique: true });

export type ExchangeHealth = InferSchemaType<typeof exchangeHealthSchema>;
export const ExchangeHealthModel: Model<ExchangeHealth> = model<ExchangeHealth>(
  'ExchangeHealth',
  exchangeHealthSchema,
);
