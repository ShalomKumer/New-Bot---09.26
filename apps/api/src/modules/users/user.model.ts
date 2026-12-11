import { model, Schema, type InferSchemaType, type Model } from 'mongoose';
import { userRoleSchema, userStatusSchema } from '@app/shared';
import { encryptedSecretSchema } from '../../platform/db/encrypted-secret-schema.js';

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

    /**
     * How the person wants the site to show their own money: hidden behind dots, or not (the eye button of the bar). A display
     * choice only - nothing a bot, an order or an exchange does reads it. Kept here, not in the browser, because the web app keeps
     * nothing on a device but the theme (iron rule 30). An older document without it reads as false.
     */
    hideAmounts: { type: Boolean, required: true, default: false },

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

    /**
     * TOTP shared secret (base32), AES-256-GCM, bound to this user (`two-factor.service.ts`).
     * Present exactly while `twoFactorEnabled` is true. Mandatory for admins before they can act.
     */
    twoFactorSecret: { type: encryptedSecretSchema, select: false },
    twoFactorEnabled: { type: Boolean, required: true, default: false },

    /**
     * A secret that is being set up: it becomes `twoFactorSecret` only when its owner types a code
     * from it, so a setup that is abandoned changes nothing. A new setup replaces it.
     */
    twoFactorPendingSecret: { type: encryptedSecretSchema, select: false },
    twoFactorPendingUntil: { type: Date, select: false },

    /**
     * The newest time step whose code was accepted. A code is good once: a step at or below this
     * one is refused, so a code that was seen (over a shoulder, in a proxy log) cannot be replayed
     * inside its 90-second window.
     */
    twoFactorLastStep: { type: Number, select: false },

    /** The lock for wrong CODES - its own, so a right password does not hand out fresh guesses. */
    twoFactorFailedCount: { type: Number, required: true, default: 0, select: false },
    twoFactorLockedUntil: { type: Date, select: false },

    /**
     * The unused backup codes, each as its keyed hash (`backup-codes.ts`) - never the code. A code is
     * spent by pulling its hash out in one atomic write, so it is good once. Present while two-factor
     * is on; a new set replaces the whole array.
     */
    twoFactorBackupCodes: { type: [String], select: false },

    /**
     * The version of each document the account accepted last (`CURRENT_LEGAL_VERSIONS` when it did).
     * Absent until it does - a Google account starts without them, and the product stays closed until
     * the person accepts. The proof is the `consents` collection, written before these.
     */
    termsVersion: { type: String, maxlength: 10 },
    privacyVersion: { type: String, maxlength: 10 },

    lastLoginAt: { type: Date },

    /**
     * Stamped into every access token (`sv`) and compared on every request. Bumping it
     * (a password reset does) kills the account's access tokens at once, rather than
     * up to 15 minutes later - the refresh sessions are revoked beside it.
     */
    sessionVersion: { type: Number, required: true, default: 0 },

    /**
     * When the last password-reset email was claimed for this account. One atomic
     * update on it is the 60-second cooldown, so two requests cannot both send.
     */
    passwordResetSentAt: { type: Date, select: false },

    /** The same for the email-change link (`account/email-change`): one atomic claim is the cooldown. */
    emailChangeSentAt: { type: Date, select: false },

    /** The same for the data-export link (`account/data-export`). */
    dataExportSentAt: { type: Date, select: false },

    /** The same for the account-deletion link (`account/delete-account`). */
    deleteAccountSentAt: { type: Date, select: false },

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
        delete ret['twoFactorPendingSecret'];
        delete ret['twoFactorPendingUntil'];
        delete ret['twoFactorLastStep'];
        delete ret['twoFactorFailedCount'];
        delete ret['twoFactorLockedUntil'];
        delete ret['twoFactorBackupCodes'];
        delete ret['failedLoginCount'];
        delete ret['lockedUntil'];
        delete ret['sessionVersion'];
        delete ret['passwordResetSentAt'];
        delete ret['emailChangeSentAt'];
        delete ret['dataExportSentAt'];
        delete ret['deleteAccountSentAt'];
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
