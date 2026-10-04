import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { exchangeIdSchema } from '@app/shared';

/** The longest account id we store; the service refuses an adapter's id above this. */
export const EXCHANGE_UID_MAX_LENGTH = 64;

/** Storage shape of an AES-256-GCM encrypted value. Never readable as-is. */
const encryptedSecretSchema = new Schema(
  {
    v: { type: Number, required: true, default: 1 },
    iv: { type: String, required: true },
    ciphertext: { type: String, required: true },
    tag: { type: String, required: true },
  },
  { _id: false },
);

/**
 * One exchange sub-account belonging to one user, with its API credentials.
 *
 * Both credential fields are `select: false`: loading an account for display
 * must never pull the secrets into memory. They are read explicitly, only by
 * the worker, only at the moment an order is placed.
 */
const exchangeAccountSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },

    exchange: { type: String, required: true, enum: exchangeIdSchema.options },

    /** What the user calls it, e.g. "BTC bot sub-account". */
    label: { type: String, required: true, trim: true, maxlength: 80 },

    /**
     * What the user calls the sub-account on the exchange (its name or email, as they typed it).
     * A label only: nothing is decided from it - `exchangeUid` is the identity.
     */
    subAccountRef: { type: String, required: true, trim: true, maxlength: 200 },

    /**
     * The exchange's own id for the account the key belongs to (Binance: `uid`), read from the
     * exchange when the key was verified - never typed by the user. This is what makes a
     * sub-account unique across the whole site: `subAccountRef` is free text and could be
     * spelled differently each time.
     */
    exchangeUid: { type: String, required: true, trim: true, maxlength: EXCHANGE_UID_MAX_LENGTH },

    apiKeyEncrypted: { type: encryptedSecretSchema, required: true, select: false },
    apiSecretEncrypted: { type: encryptedSecretSchema, required: true, select: false },

    /**
     * Recorded at connect time after we interrogate the key.
     * `canWithdraw` must be false - we refuse any key that can move funds out.
     */
    permissions: {
      canTrade: { type: Boolean, required: true, default: false },
      canWithdraw: { type: Boolean, required: true, default: false },
      verifiedAt: { type: Date },
    },

    /** Set false when the exchange starts rejecting the key, so we stop retrying. */
    isUsable: { type: Boolean, required: true, default: true },
    lastVerifiedAt: { type: Date },
    lastErrorAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret['apiKeyEncrypted'];
        delete ret['apiSecretEncrypted'];
        // Not for clients: nothing in the product shows it.
        delete ret['exchangeUid'];
        delete ret['__v'];
        return ret;
      },
    },
  },
);

// No two connections - by one user or two - can share a sub-account on the exchange: it is
// identified by the exchange's own id for it, so retyping the reference does not get around this.
// A sub-account that two bots (or two people) trade on at once would have them fight over one
// balance. (`subAccountRef` is only a label, so it has no index of its own.)
exchangeAccountSchema.index({ exchange: 1, exchangeUid: 1 }, { unique: true });

exchangeAccountSchema.pre('validate', function preValidate() {
  if (this.permissions?.canWithdraw === true) {
    // The single most important money-safety rule in the platform.
    throw new Error('Refusing to store an API key that has withdrawal permission');
  }
});

export type ExchangeAccount = InferSchemaType<typeof exchangeAccountSchema>;
export const ExchangeAccountModel: Model<ExchangeAccount> = model<ExchangeAccount>(
  'ExchangeAccount',
  exchangeAccountSchema,
);
