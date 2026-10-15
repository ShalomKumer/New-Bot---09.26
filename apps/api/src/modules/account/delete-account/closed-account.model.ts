import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * What is left of an account once it is deleted: the evidence that it existed, and nothing else.
 *
 * The privacy policy keeps the consents and the security log after an account is closed (to prove what
 * was accepted, and to defend a claim). Both are found by the account's id, which by then names nobody -
 * so, to connect a later claim to its rows, a row here holds the id and a keyed fingerprint of the
 * address (`emailFingerprint`): from an address one can compute the fingerprint and find the id, but the
 * address cannot be read back from the row. It is written when the deletion is claimed, before anything
 * is erased, and by nothing else.
 */
const closedAccountSchema = new Schema(
  {
    userId: { type: Types.ObjectId, required: true, unique: true },
    /** HMAC-SHA256 of the address under a key derived from `ENCRYPTION_KEY` (`account-erasure.ts`). */
    emailFingerprint: { type: String, required: true, index: true },
    closedAt: { type: Date, required: true },
  },
  { timestamps: false },
);

export type ClosedAccount = InferSchemaType<typeof closedAccountSchema>;
export const ClosedAccountModel: Model<ClosedAccount> = model<ClosedAccount>(
  'ClosedAccount',
  closedAccountSchema,
);
