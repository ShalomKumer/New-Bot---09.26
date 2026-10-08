import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * "This browser has just proven the first factor (the password, or Google) for this account, and
 * owes the second." It is what stands between the password and a session for an account with
 * two-factor authentication on: a right password issues one of these instead of cookies, and only a
 * right code turns it into a session.
 *
 * Only the token's SHA-256 is stored (the token itself lives in an httpOnly cookie for five
 * minutes), and it is spent atomically, so one challenge is one session at most.
 */
const twoFactorChallengeSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },

    /**
     * The user's `sessionVersion` when the first factor was proven. A password change or reset, or
     * turning 2FA on or off, moves the version and so kills every challenge still waiting.
     */
    sessionVersion: { type: Number, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates.
twoFactorChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type TwoFactorChallenge = InferSchemaType<typeof twoFactorChallengeSchema>;
export const TwoFactorChallengeModel: Model<TwoFactorChallenge> = model<TwoFactorChallenge>(
  'TwoFactorChallenge',
  twoFactorChallengeSchema,
);
