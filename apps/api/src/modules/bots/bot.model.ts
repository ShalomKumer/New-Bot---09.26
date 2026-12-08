import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { botStatusSchema, exchangeIdSchema } from '@app/shared';
import { encryptedSecretSchema } from '../../platform/db/encrypted-secret-schema.js';
import { DEFAULT_EXCHANGES } from './bot.constants.js';

/**
 * The public trading bot users subscribe to: one strategy, one pair, one
 * timeframe. Published by an admin.
 */
const botSchema = new Schema(
  {
    /**
     * Stable public identifier carried in the TradingView webhook payload.
     * Immutable once the bot is live - changing it would silently orphan every
     * alert already configured in TradingView.
     */
    key: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9][a-z0-9-]*[a-z0-9]$/,
      minlength: 3,
      maxlength: 64,
      immutable: true,
    },

    name: { type: String, required: true, trim: true, maxlength: 120 },
    shortDescription: { type: String, trim: true, maxlength: 200 },
    description: { type: String, maxlength: 5000 },

    /**
     * The pair this bot trades, as the exchange names it, e.g. BTCUSDT.
     * `match`/`minlength` mirror `botSymbolSchema` in packages/shared so a
     * write that bypasses the API's Zod validation still can't store a
     * malformed value - the same defense-in-depth `key` already has.
     */
    symbol: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: /^[A-Z0-9]+$/,
      minlength: 3,
      maxlength: 20,
    },
    /** Mirrors `botTimeframeSchema` in packages/shared - see `symbol` above. */
    timeframe: {
      type: String,
      required: true,
      trim: true,
      match: /^[1-9][0-9]*(m|h|[dD]|[wW]|M)$/,
      minlength: 2,
      maxlength: 10,
    },

    /** Exchanges this bot can run on. A connection's exchange must be in here. */
    supportedExchanges: {
      type: [String],
      required: true,
      enum: exchangeIdSchema.options,
      default: () => [...DEFAULT_EXCHANGES],
    },

    status: { type: String, required: true, enum: botStatusSchema.options, default: 'draft' },

    /**
     * Per-bot HMAC secret for verifying inbound webhooks. Encrypted rather than
     * hashed because we must recompute the signature, not just compare a digest.
     */
    webhookSecretEncrypted: { type: encryptedSecretSchema, required: true, select: false },

    createdBy: { type: Types.ObjectId, ref: 'User', required: true },

    /**
     * When the operators were last mailed about a refused alert of this strategy. The hourly throttle claims it in one atomic
     * update (`webhooks/refusal-notifier.ts`), so a stream of refused alerts is one mail an hour, not one a request.
     */
    lastRefusalAlertAt: { type: Date },

    /**
     * `totalConnections` is deliberately not tracked here: a stored counter
     * that nothing keeps in sync would drift the moment a connection is
     * deleted anywhere but through this exact code path. Count live from
     * `ConnectionModel` instead if that number is ever needed.
     */
    stats: {
      totalSignals: { type: Number, required: true, default: 0, min: 0 },
      lastSignalAt: { type: Date },
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret['webhookSecretEncrypted'];
        delete ret['lastRefusalAlertAt'];
        // The field of a picture address was removed (iron rule L7); a value that an earlier version stored is never answered.
        delete ret['imageUrl'];
        delete ret['__v'];
        return ret;
      },
    },
  },
);

export type Bot = InferSchemaType<typeof botSchema>;
export const BotModel: Model<Bot> = model<Bot>('Bot', botSchema);
