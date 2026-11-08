import { Types } from 'mongoose';
import { guideStepsSchema, imageIdsOf, type ExchangeId } from '@app/shared';
import { NotFoundError } from '../../platform/http/errors.js';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import {
  GuideImageUnknownError,
  GuideVersionConflictError,
  UnsupportedImageError,
} from './guide.errors.js';
import { GuideModel, type Guide } from './guide.model.js';
import { GuideImageModel } from './guide-image.model.js';
import { sniffImageType } from './guide-image-type.js';
import type { GuideService, GuideView } from './guide.types.js';

// What the rest of the code imports from here. The error classes and the types live in `guide.errors.ts` and
// `guide.types.ts`; this file stays the one door and keeps the factory.
export {
  GuideImageUnknownError,
  GuideVersionConflictError,
  UnsupportedImageError,
} from './guide.errors.js';
export type { GuideImageView, GuideService, GuideView } from './guide.types.js';

/** An unsaved-but-uploaded image is given this long to be saved into a guide before it is swept. */
const ORPHAN_GRACE_MS = 60 * 60 * 1000;

/** The view of an exchange nobody has written a guide for yet: version 0, no steps. */
const emptyGuide = (exchange: ExchangeId): GuideView => ({
  exchange,
  steps: [],
  version: 0,
  updatedAt: null,
});

/** Builds the guides service. The helpers inside read the logger, so they live with the factory. */
export const createGuideService = ({ logger }: { logger: Logger }): GuideService => {
  const audit = createAuditService(logger);

  // Re-parsed on the way out: what leaves the API is exactly what the shared schema describes. A
  // stored guide that no longer parses is shown as empty (and logged) rather than failing - the
  // users can still connect, and an admin can overwrite it at the version it has.
  const toView = (exchange: ExchangeId, guide: Guide & { updatedAt?: Date }): GuideView => {
    const parsed = guideStepsSchema.safeParse(guide.steps);
    if (!parsed.success) {
      logger.error({ exchange }, 'Stored guide does not match the schema; showing it as empty');
    }
    return {
      exchange,
      steps: parsed.success ? parsed.data : [],
      version: guide.version,
      updatedAt: guide.updatedAt?.toISOString() ?? null,
    };
  };

  /** Deletes what a save left unreferenced: images it removed, and uploads that never got saved. */
  const sweepImages = async (
    exchange: ExchangeId,
    kept: readonly string[],
    previous: readonly string[],
  ): Promise<void> => {
    try {
      await GuideImageModel.deleteMany({
        exchange,
        _id: { $nin: kept },
        $or: [
          { _id: { $in: previous } },
          { createdAt: { $lt: new Date(Date.now() - ORPHAN_GRACE_MS) } },
        ],
      });
    } catch (error) {
      // Only garbage is left behind; the save itself stands.
      logger.warn({ err: error, exchange }, 'Could not sweep unreferenced guide images');
    }
  };

  return {
    async get(exchange) {
      const guide = await GuideModel.findOne({ exchange }).lean();
      return guide === null ? emptyGuide(exchange) : toView(exchange, guide);
    },

    async save(exchange, input, adminId, meta) {
      const referenced = imageIdsOf(input.steps);
      if (referenced.length > 0) {
        const found = await GuideImageModel.countDocuments({ _id: { $in: referenced }, exchange });
        if (found !== referenced.length) throw new GuideImageUnknownError();
      }

      const before = await GuideModel.findOne({ exchange }).select('steps').lean();
      // What the last version showed; if it cannot be read, the age rule in the sweep still applies.
      const previousSteps = before === null ? null : guideStepsSchema.safeParse(before.steps);
      const previous = previousSteps?.success === true ? imageIdsOf(previousSteps.data) : [];

      let saved: (Guide & { updatedAt?: Date }) | null;
      if (input.expectedVersion === 0) {
        try {
          const created = await GuideModel.create({
            exchange,
            steps: input.steps,
            version: 1,
            updatedBy: adminId,
          });
          saved = created.toObject();
        } catch (error) {
          if (isDuplicateKeyError(error)) throw new GuideVersionConflictError();
          throw error;
        }
      } else {
        saved = await GuideModel.findOneAndUpdate(
          { exchange, version: input.expectedVersion },
          { $set: { steps: input.steps, updatedBy: adminId }, $inc: { version: 1 } },
          { returnDocument: 'after' },
        ).lean();
        if (saved === null) throw new GuideVersionConflictError();
      }

      await sweepImages(exchange, referenced, previous);

      audit.record({
        action: 'guide.saved',
        actorUserId: adminId,
        targetType: 'guide',
        targetId: exchange,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { version: saved.version, steps: input.steps.length, images: referenced.length },
      });
      return toView(exchange, saved);
    },

    async addImage(exchange, data, adminId, meta) {
      const contentType = sniffImageType(data);
      if (contentType === null) throw new UnsupportedImageError();

      const image = await GuideImageModel.create({
        exchange,
        contentType,
        data,
        size: data.length,
        createdBy: adminId,
      });

      audit.record({
        action: 'guide.image_uploaded',
        actorUserId: adminId,
        targetType: 'guide',
        targetId: exchange,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { imageId: image.id as string, contentType, size: data.length },
      });
      return { id: image.id as string, contentType, size: data.length };
    },

    async getImage(id, { includeUnpublished }) {
      if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Image not found');
      const image = await GuideImageModel.findById(id);
      if (image === null) throw new NotFoundError('Image not found');

      if (!includeUnpublished) {
        const shown = await GuideModel.exists({
          exchange: image.exchange,
          'steps.blocks.imageId': id,
        });
        if (shown === null) throw new NotFoundError('Image not found');
      }
      return { contentType: image.contentType, data: image.data };
    },
  };
};
