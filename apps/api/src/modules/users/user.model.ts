import { model, Schema, type InferSchemaType, type Model } from 'mongoose';
import { userRoleSchema, userStatusSchema } from '@app/shared';

/**
 * A person with an account.
 *
 * Sign-in can be by password, by Google, or both - but never neither, which the
 * pre-validate hook below enforces. `passwordHash` and the 2FA secret are
 * `select: false`, so a plain `findById` can never accidentally load them into
 * a response.
 */
const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    emailVerified: { type: Boolean, required: true, default: false },

    displayName: { type: String, required: true, trim: true, maxlength: 80 },

    /** Argon2id hash. Absent for accounts that only ever sign in with Google. */
    passwordHash: { type: String, select: false },

    /**
     * Google's stable subject id. Never the email: an email can be reassigned,
     * the subject id cannot, and matching on email alone is how account-takeover
     * happens when linking social logins.
     */
    googleId: { type: String, unique: true, sparse: true },

    role: { type: String, required: true, enum: userRoleSchema.options, default: 'user' },
    status: { type: String, required: true, enum: userStatusSchema.options, default: 'active' },

    /** TOTP shared secret, encrypted. Mandatory for admins before they can act. */
    twoFactorSecret: { type: String, select: false },
    twoFactorEnabled: { type: Boolean, required: true, default: false },

    lastLoginAt: { type: Date },

    /**
     * Brute-force protection. Counted per account (not per IP) so an attacker
     * rotating addresses still hits the lock. Reset to zero on a successful login.
     */
    failedLoginCount: { type: Number, required: true, default: 0, select: false },
    lockedUntil: { type: Date, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        // Defence in depth: even if a query explicitly selects them, they never
        // survive serialisation to a client.
        delete ret['passwordHash'];
        delete ret['twoFactorSecret'];
        delete ret['failedLoginCount'];
        delete ret['lockedUntil'];
        delete ret['__v'];
        return ret;
      },
    },
  },
);

userSchema.pre('validate', function preValidate() {
  const hasPassword = typeof this.passwordHash === 'string' && this.passwordHash.length > 0;
  const hasGoogle = typeof this.googleId === 'string' && this.googleId.length > 0;

  if (!hasPassword && !hasGoogle) {
    throw new Error('A user must have either a password or a linked Google account');
  }
});

export type User = InferSchemaType<typeof userSchema>;
export const UserModel: Model<User> = model<User>('User', userSchema);
