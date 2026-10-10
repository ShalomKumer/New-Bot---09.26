import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * One row per data-export link ever emailed (to the account's own, verified address).
 *
 * Only the newest link of an account is valid (asking again deletes the rest), a link works once
 * (`usedAt`), and it dies with `expiresAt`. It is tied to the account as it was when it was asked
 * for - the address it went to and its `sessionVersion` - so a password reset, a sign-out of the
 * other devices, two-factor on or off, or a change of address in between kills it.
 */
const dataExportTokenSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },

    /** SHA-256 of the token. The token itself exists only inside the email. */
    tokenHash: { type: String, required: true, unique: true },

    /** The address the link was sent to: a link must not outlive a change of the account's email. */
    email: { type: String, required: true },
    /** The account's `sessionVersion` when asked: a link outlives no event that ended the sessions. */
    sessionVersion: { type: Number, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates forever.
dataExportTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type DataExportToken = InferSchemaType<typeof dataExportTokenSchema>;
export const DataExportTokenModel: Model<DataExportToken> = model<DataExportToken>(
  'DataExportToken',
  dataExportTokenSchema,
);
