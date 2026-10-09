import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * "This browser has just proven, with Google, that it is the Google account this account belongs to."
 * It is what stands between a session and a first password for an account that signs in with Google
 * only: a stolen session cookie on its own can never plant a password, because it comes with no grant.
 * A grant is issued in exactly two places - the Google callback of a brand-new registration, and the
 * Google callback of a deliberate "add a password" round trip whose Google account is the very one
 * linked to this account.
 *
 * Only the token's SHA-256 is stored (the token itself lives in an httpOnly cookie for ten minutes),
 * and it is spent atomically, so one grant is one password at most.
 */
const addPasswordGrantSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },

    /**
     * The user's `sessionVersion` when Google was proven. Anything that ends the account's sessions
     * (signing the other devices out, or the password this grant is for) moves the version and so
     * kills every grant still waiting.
     */
    sessionVersion: { type: Number, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates.
addPasswordGrantSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AddPasswordGrant = InferSchemaType<typeof addPasswordGrantSchema>;
export const AddPasswordGrantModel: Model<AddPasswordGrant> = model<AddPasswordGrant>(
  'AddPasswordGrant',
  addPasswordGrantSchema,
);
