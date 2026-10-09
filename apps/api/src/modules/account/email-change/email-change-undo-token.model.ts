import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * One row per "this was not me" link ever emailed to an account's OLD address when its address was
 * changed.
 *
 * Unlike every other email link it is NOT tied to the account's `sessionVersion`: it exists for the
 * owner who lost the account to someone holding a session, and that someone can change the password,
 * turn two-factor on or sign the other devices out - none of which may kill the owner's way back. It
 * dies when it is used (with every other undo link of the account), when it expires, or with the account.
 */
const emailChangeUndoTokenSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },

    /** SHA-256 of the token. The token itself exists only inside the email. */
    tokenHash: { type: String, required: true, unique: true },

    /**
     * The address the account had before the change, and the one the link puts back. While the link
     * is live nobody can register with it (otherwise a stranger could squat on it and block the undo).
     */
    restoreEmail: { type: String, required: true, index: true },
    /** Whether a Google sign-in was linked when the address changed: one added afterwards is not the owner's. */
    hadGoogle: { type: Boolean, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates forever.
emailChangeUndoTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type EmailChangeUndoToken = InferSchemaType<typeof emailChangeUndoTokenSchema>;
export const EmailChangeUndoTokenModel: Model<EmailChangeUndoToken> = model<EmailChangeUndoToken>(
  'EmailChangeUndoToken',
  emailChangeUndoTokenSchema,
);

/** True while an undo link for this address can still be used: nobody may register with it then. */
export const isHeldForUndo = async (email: string): Promise<boolean> =>
  (await EmailChangeUndoTokenModel.exists({
    restoreEmail: email,
    usedAt: null,
    expiresAt: { $gt: new Date() },
  })) !== null;
