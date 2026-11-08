import { AppError, ConflictError } from '../../platform/http/errors.js';

/** Someone saved the guide since this admin opened it: the version they hold is stale. */
export class GuideVersionConflictError extends ConflictError {
  constructor() {
    super(
      'This guide was changed by someone else since you opened it. Reload it and try again.',
      'GUIDE_VERSION_CONFLICT',
    );
  }
}

/** The guide points at an image that was not uploaded for this exchange. */
export class GuideImageUnknownError extends AppError {
  constructor() {
    super(
      'The guide points at an image that does not exist for this exchange',
      400,
      'GUIDE_IMAGE_UNKNOWN',
    );
  }
}

/** The upload is not a PNG, a JPEG or a WebP, judged by its bytes and not by its name. */
export class UnsupportedImageError extends AppError {
  constructor() {
    super('Only PNG, JPEG and WebP images are accepted', 415, 'UNSUPPORTED_IMAGE_TYPE');
  }
}
