import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * One row per "this was not me" link ever emailed to an account's OLD address when its address was
 * changed.
 *
 * Unlike every other email link it is NOT tied to the account's `sessionVersion`: it exists for the
 * owner who lost the account to someone holding a session, and that someone can change the password
 * or sign the other devices out - neither may kill the owner's way back. (Turning two-factor on does
 * not either, but the link then asks for a code the owner may not have: that is accepted and goes
 * through the operator, `docs/account.md`.) It dies when it is used (with every other undo link of the
 * account), when it expires, or with the account.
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

/** How long a link just spent still holds its address: the write that puts it back is on its way. */
const JUST_SPENT_SECONDS = 60;

/**
 * True while an undo link for this address can still be used - or was spent a moment ago and the
 * address is about to be written back: nobody may register with it then. (Once the write has
 * happened the account has the address and the usual "taken" answer takes over.)
 */
export const isHeldForUndo = async (email: string): Promise<boolean> => {
  const now = new Date();
  return (
    (await EmailChangeUndoTokenModel.exists({
      restoreEmail: email,
      $or: [
        { usedAt: null, expiresAt: { $gt: now } },
        { usedAt: { $gt: new Date(now.getTime() - JUST_SPENT_SECONDS * 1000) } },
      ],
    })) !== null
  );
};
