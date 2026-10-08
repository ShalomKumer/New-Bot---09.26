import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * One row per reset link ever emailed.
 *
 * Only the newest link for a user is valid (issuing a new one deletes the rest), a link works once
 * (`usedAt`), and it dies with `expiresAt` - an hour after it was sent. Unlike a verification link
 * it is redeemed WITHOUT being signed in (whoever forgot the password cannot sign in), so what
 * binds it to the account is that only the inbox holds the token, and only its hash is stored here.
 */
const passwordResetTokenSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },

    /** SHA-256 of the token. The token itself exists only inside the email. */
    tokenHash: { type: String, required: true, unique: true },

    /** The address the link was sent to: a link must not outlive a change of the account's email. */
    email: { type: String, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates forever.
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type PasswordResetToken = InferSchemaType<typeof passwordResetTokenSchema>;
export const PasswordResetTokenModel: Model<PasswordResetToken> = model<PasswordResetToken>(
  'PasswordResetToken',
  passwordResetTokenSchema,
);
