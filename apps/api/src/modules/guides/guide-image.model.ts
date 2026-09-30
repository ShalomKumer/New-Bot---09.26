import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { exchangeIdSchema, GUIDE_IMAGE_CONTENT_TYPES, GUIDE_IMAGE_MAX_BYTES } from '@app/shared';

/**
 * One uploaded guide screenshot, kept in the database itself: no file storage to secure or
 * configure, and it is backed up with everything else. Immutable once stored - a changed
 * screenshot is a new image - which is what lets it be cached forever by its id.
 */
const guideImageSchema = new Schema(
  {
    exchange: { type: String, required: true, enum: exchangeIdSchema.options },
    /** The type found by reading the bytes, never the one the uploader claimed. */
    contentType: { type: String, required: true, enum: GUIDE_IMAGE_CONTENT_TYPES },
    data: { type: Buffer, required: true },
    size: { type: Number, required: true, min: 1, max: GUIDE_IMAGE_MAX_BYTES },
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Cleanup looks at one exchange's images by age.
guideImageSchema.index({ exchange: 1, createdAt: 1 });

export type GuideImage = InferSchemaType<typeof guideImageSchema>;
export const GuideImageModel: Model<GuideImage> = model<GuideImage>('GuideImage', guideImageSchema);
