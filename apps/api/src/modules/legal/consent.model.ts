import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { consentViaSchema, legalDocumentSchema } from '@app/shared';

/**
 * One row per time a person agreed to one version of one document: the proof that they did, when,
 * from where, and in which action.
 *
 * Append-only, like the audit log: nothing in the application updates or deletes a row - not when a
 * bot is deleted (the risk disclosure stays on record for the bot it was accepted for) and not when
 * a newer version is accepted. The user's own `termsVersion` / `privacyVersion` only say what the
 * gate has to know; THIS is the evidence, and it is written first.
 */
const consentSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true },
    document: { type: String, required: true, enum: legalDocumentSchema.options },
    /** The version that was on screen (`CURRENT_LEGAL_VERSIONS` when it was accepted). */
    version: { type: String, required: true, maxlength: 10 },
    via: { type: String, required: true, enum: consentViaSchema.options },
    /**
     * Only for the risk disclosure: the bot it was accepted for. Kept when the bot is gone, and also
     * when the bot was never saved (the start failed after the click) - the click still happened.
     */
    botId: { type: Types.ObjectId },
    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 400 },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: false },
);

// The same acceptance twice (a double click, two tabs) is one row. A missing `botId` counts as null,
// so terms and privacy are unique per user and version, and the risk disclosure per bot.
consentSchema.index({ userId: 1, document: 1, version: 1, botId: 1 }, { unique: true });

export type Consent = InferSchemaType<typeof consentSchema>;
export const ConsentModel: Model<Consent> = model<Consent>('Consent', consentSchema);
