import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * One row per refresh token ever issued.
 *
 * Tokens rotate: using one revokes it and issues a replacement in the same
 * `familyId`. If a token that was already rotated shows up again, someone is
 * replaying a stolen copy - and the whole family is revoked, logging out both
 * the thief and the victim, who then simply signs in again.
 */
const refreshSessionSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },

    /** SHA-256 of the token. The token itself is never stored. */
    tokenHash: { type: String, required: true, unique: true },

    /** Links every rotation of one sign-in together. */
    familyId: { type: String, required: true, index: true },

    /**
     * The user's `sessionVersion` when this sign-in started. A password reset moves the user's
     * version, which ends every session that started under the old one - even one the reset's
     * sweep over the rows missed (a sign-in that was in flight, or a sweep that never finished).
     */
    sessionVersion: { type: Number, required: true, default: 0 },

    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    replacedByHash: { type: String },

    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 400 },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates forever.
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RefreshSession = InferSchemaType<typeof refreshSessionSchema>;
export const RefreshSessionModel: Model<RefreshSession> = model<RefreshSession>(
  'RefreshSession',
  refreshSessionSchema,
);
