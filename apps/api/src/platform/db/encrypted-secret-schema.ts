import { Schema } from 'mongoose';

/**
 * Storage shape of an AES-256-GCM encrypted value (see `platform/crypto/secret-box.ts`). Never
 * readable as-is. One definition for every model that keeps one - a change to the shape (a new
 * `v`, a key id for rotation) is made here, once.
 */
export const encryptedSecretSchema = new Schema(
  {
    v: { type: Number, required: true, default: 1 },
    iv: { type: String, required: true },
    ciphertext: { type: String, required: true },
    tag: { type: String, required: true },
  },
  { _id: false },
);
