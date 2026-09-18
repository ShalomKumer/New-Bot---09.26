import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * One row per verification link ever emailed.
 *
 * Only the newest link for a user is valid (issuing a new one deletes the
 * rest), a link works once (`usedAt`), and it dies with `expiresAt` - so a
 * verification email that sat in an inbox for a month is worthless to whoever
 * finds it.
 */
const emailVerificationTokenSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },

    /** SHA-256 of the token. The token itself exists only inside the email. */
    tokenHash: { type: String, required: true, unique: true },

    /**
     * The address the link was sent to. If the account's email changes before
     * the link is used, the link must not verify the NEW address.
     */
    email: { type: String, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates forever.
emailVerificationTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type EmailVerificationToken = InferSchemaType<typeof emailVerificationTokenSchema>;
export const EmailVerificationTokenModel: Model<EmailVerificationToken> =
  model<EmailVerificationToken>('EmailVerificationToken', emailVerificationTokenSchema);
