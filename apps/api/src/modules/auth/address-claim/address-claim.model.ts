import { model, Schema, type InferSchemaType, type Model } from 'mongoose';

/**
 * The link that lets whoever controls an inbox take over an address that an UNVERIFIED account holds
 * (`address-claim.service.ts`). One row per address, replaced by every new link, so only the newest
 * works and the row itself is the 60-second cooldown (`sentAt`, claimed in one atomic write).
 *
 * It belongs to no account: the address may be held by a typo, or by a stranger, and the person who owns
 * the inbox has no account yet. So it points at none - the account that gets erased when the link is
 * used is looked up by the address at that moment, never named here.
 */
const addressClaimSchema = new Schema(
  {
    /** The address the link went to. One row per address: the unique index is the cooldown's atomicity. */
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },

    /** SHA-256 of the token. The token itself exists only inside the email. */
    tokenHash: { type: String, required: true, unique: true },

    /** When this link was mailed: a new one is refused until a minute has passed. */
    sentAt: { type: Date, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true },
);

// MongoDB deletes expired rows itself; nothing accumulates forever.
addressClaimSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AddressClaim = InferSchemaType<typeof addressClaimSchema>;
export const AddressClaimModel: Model<AddressClaim> = model<AddressClaim>(
  'AddressClaim',
  addressClaimSchema,
);
