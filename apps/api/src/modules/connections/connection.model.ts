import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { connectionPauseReasonSchema, connectionStatusSchema } from '@app/shared';

/**
 * Links a user's exchange sub-account to one bot. This is what makes someone a
 * subscriber: when a signal arrives, we fan out across the active connections
 * of that bot.
 */
const connectionSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    botId: { type: Types.ObjectId, ref: 'Bot', required: true, index: true },
    exchangeAccountId: { type: Types.ObjectId, ref: 'ExchangeAccount', required: true },

    status: {
      type: String,
      required: true,
      enum: connectionStatusSchema.options,
      default: 'active',
    },

    /** Why we disabled it, when we did so automatically (bad key, no balance). */
    disabledReason: { type: String, maxlength: 300 },

    /** Set when the system (not the owner) paused it; cleared the moment the owner changes it. */
    pauseReason: { type: String, enum: connectionPauseReasonSchema.options },

    lastTradeAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret['__v'];
        return ret;
      },
    },
  },
);

// One connection per user per bot: subscribing twice makes no sense and would
// double every trade.
connectionSchema.index({ userId: 1, botId: 1 }, { unique: true });

/**
 * THE rule that makes "trade 100% of the balance" safe.
 *
 * A sub-account may be connected to exactly one bot. Without this, two bots
 * would each try to spend the whole balance of the same sub-account and one of
 * them would silently fail or partially fill. Enforced by the database, not by
 * application code, so no code path can ever bypass it.
 */
connectionSchema.index({ exchangeAccountId: 1 }, { unique: true });

export type Connection = InferSchemaType<typeof connectionSchema>;
export const ConnectionModel: Model<Connection> = model<Connection>('Connection', connectionSchema);
