import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { REFRESH_ABSOLUTE_TTL_SECONDS } from './session-lifetime.js';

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

    /**
     * When the person signed in. Every renewal of the sign-in copies it and none moves it, so the absolute
     * limit (30 days) counts from here (`session-lifetime.ts`). No default on purpose: a code path that forgets
     * it fails loudly instead of quietly starting a new count. A row without it is from before the limit
     * existed, and is refused.
     */
    signedInAt: { type: Date, required: true },

    /** The sooner of 7 days after this token was issued and `signedInAt` + 30 days. */
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    replacedByHash: { type: String },

    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 400 },
  },
  { timestamps: true },
);

// MongoDB deletes the rows of a sign-in 30 days after it began; nothing accumulates forever. Not at `expiresAt`:
// a token that was renewed away stays until its whole sign-in could no longer be live, or a replay of it
// (reuse detection) would find nothing and the family it belongs to would go on. The checks never lean on this
// deletion (it runs about once a minute): they read `expiresAt` and `signedInAt` themselves.
refreshSessionSchema.index({ signedInAt: 1 }, { expireAfterSeconds: REFRESH_ABSOLUTE_TTL_SECONDS });

export type RefreshSession = InferSchemaType<typeof refreshSessionSchema>;
export const RefreshSessionModel: Model<RefreshSession> = model<RefreshSession>(
  'RefreshSession',
  refreshSessionSchema,
);
