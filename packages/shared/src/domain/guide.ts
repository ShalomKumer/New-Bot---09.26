import { z } from 'zod';

/**
 * The step-by-step "how to connect your sub-account" guide. One guide per exchange, edited by an
 * admin on the site. Everything in it is plain data: text is shown as text (never HTML or
 * markdown) and an image is a reference to an uploaded file, never a URL someone typed.
 */

/** How big a guide may grow; the API refuses more and the editor stops offering it. */
export const GUIDE_LIMITS = {
  maxSteps: 30,
  maxBlocksPerStep: 20,
  titleMax: 120,
  paragraphMax: 2000,
  altMax: 200,
} as const;

/** Screenshots only. SVG is deliberately absent: it can carry script. */
export const GUIDE_IMAGE_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type GuideImageContentType = (typeof GUIDE_IMAGE_CONTENT_TYPES)[number];

/** The largest picture a guide accepts: 3 MB. */
export const GUIDE_IMAGE_MAX_BYTES = 3 * 1024 * 1024;

/** The one place the image URL is built, so the API route and the page can never drift apart. */
export const guideImagePath = (imageId: string): string => `/api/guide-images/${imageId}`;

/** Client-generated, stable across edits so a list keeps its keys. Not a secret, not an ObjectId. */
const localIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const imageIdSchema = z.string().regex(/^[a-f0-9]{24}$/);

/** A block of plain text inside a step. */
export const guideParagraphSchema = z
  .object({
    id: localIdSchema,
    type: z.literal('paragraph'),
    text: z.string().trim().min(1).max(GUIDE_LIMITS.paragraphMax),
  })
  .strict();

/** A block that shows an uploaded picture, by the id of the stored file. */
export const guideImageBlockSchema = z
  .object({
    id: localIdSchema,
    type: z.literal('image'),
    imageId: imageIdSchema,
    /** Required: a screenshot with no description is invisible to a screen reader. */
    alt: z.string().trim().min(1).max(GUIDE_LIMITS.altMax),
  })
  .strict();

/** One block of a step: a paragraph or a picture, told apart by `type`. */
export const guideBlockSchema = z.discriminatedUnion('type', [
  guideParagraphSchema,
  guideImageBlockSchema,
]);
export type GuideBlock = z.infer<typeof guideBlockSchema>;

/** One step of a guide: a title and its blocks, in order. */
export const guideStepSchema = z
  .object({
    id: localIdSchema,
    title: z.string().trim().min(1).max(GUIDE_LIMITS.titleMax),
    blocks: z.array(guideBlockSchema).max(GUIDE_LIMITS.maxBlocksPerStep),
  })
  .strict();
export type GuideStep = z.infer<typeof guideStepSchema>;

/** Every step and block id must be unique across the guide: the editor keys on them. */
const hasUniqueIds = (steps: readonly GuideStep[]): boolean => {
  const seen = new Set<string>();
  for (const step of steps) {
    for (const id of [step.id, ...step.blocks.map((block) => block.id)]) {
      if (seen.has(id)) return false;
      seen.add(id);
    }
  }
  return true;
};

/** All the steps of a guide: within the limit, and with no id used twice. */
export const guideStepsSchema = z
  .array(guideStepSchema)
  .max(GUIDE_LIMITS.maxSteps)
  .refine(hasUniqueIds, { message: 'Step and block ids must be unique' });

/** Every image a guide points at, without duplicates. */
export const imageIdsOf = (steps: readonly GuideStep[]): string[] => {
  const ids = new Set<string>();
  for (const step of steps) {
    for (const block of step.blocks) {
      if (block.type === 'image') ids.add(block.imageId);
    }
  }
  return [...ids];
};

/** What an admin sends to save a guide. `expectedVersion` makes a stale save fail, not overwrite. */
export const saveGuideSchema = z
  .object({
    expectedVersion: z.number().int().min(0),
    steps: guideStepsSchema,
  })
  .strict();
export type SaveGuideInput = z.infer<typeof saveGuideSchema>;
