import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { exchangeIdSchema, GUIDE_LIMITS } from '@app/shared';

// `id` is a real field here (the editor's stable key), so Mongoose's own `id` virtual is off.
const blockSchema = new Schema(
  {
    id: { type: String, required: true, match: /^[A-Za-z0-9_-]{1,40}$/ },
    type: { type: String, required: true, enum: ['paragraph', 'image'] },
    text: { type: String, maxlength: GUIDE_LIMITS.paragraphMax },
    imageId: { type: String, match: /^[a-f0-9]{24}$/ },
    alt: { type: String, maxlength: GUIDE_LIMITS.altMax },
  },
  { _id: false, id: false },
);

const stepSchema = new Schema(
  {
    id: { type: String, required: true, match: /^[A-Za-z0-9_-]{1,40}$/ },
    title: { type: String, required: true, maxlength: GUIDE_LIMITS.titleMax },
    blocks: { type: [blockSchema], default: [] },
  },
  { _id: false, id: false },
);

/**
 * The "how to connect your sub-account" guide for one exchange, edited by an admin. One document
 * per exchange (the unique index), shared by every strategy that runs on it.
 *
 * `version` only ever goes up by one per save. A save names the version it was based on, so an
 * admin looking at a stale copy cannot silently overwrite what another admin just saved.
 */
const guideSchema = new Schema(
  {
    exchange: { type: String, required: true, enum: exchangeIdSchema.options, unique: true },
    steps: { type: [stepSchema], default: [] },
    version: { type: Number, required: true, default: 1, min: 1 },
    updatedBy: { type: Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export type Guide = InferSchemaType<typeof guideSchema>;
export const GuideModel: Model<Guide> = model<Guide>('Guide', guideSchema);
