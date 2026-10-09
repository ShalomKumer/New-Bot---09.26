import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * One row per email-change link ever emailed (to the NEW address).
 *
 * Only the newest link of an account is valid (asking again deletes the rest), a link works once
 * (`usedAt`), and it dies with `expiresAt`. It is also tied to the account as it was when it was
 * asked for - the address it had and its `sessionVersion` - so a password change, a reset, turning
 * two-factor on or off, or another change in between kills it.
 */
const emailChangeTokenSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },

    /** SHA-256 of the token. The token itself exists only inside the email. */
    tokenHash: { type: String, required: true, unique: true },

    /** The address the account had when the change was asked for. */
    fromEmail: { type: String, required: true },
    /** The address the link was sent to, and the one the account gets when the link is used. */
    newEmail: { type: String, required: true },
    /** The account's `sessionVersion` when asked: a link outlives no event that ended the sessions. */
    sessionVersion: { type: Number, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates forever.
emailChangeTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type EmailChangeToken = InferSchemaType<typeof emailChangeTokenSchema>;
export const EmailChangeTokenModel: Model<EmailChangeToken> = model<EmailChangeToken>(
  'EmailChangeToken',
  emailChangeTokenSchema,
);
