import { GUIDE_IMAGE_CONTENT_TYPES, GUIDE_IMAGE_MAX_BYTES } from '@app/shared';

export const ACCEPTED_TYPES: readonly string[] = GUIDE_IMAGE_CONTENT_TYPES;
export const MAX_MB = GUIDE_IMAGE_MAX_BYTES / (1024 * 1024);
