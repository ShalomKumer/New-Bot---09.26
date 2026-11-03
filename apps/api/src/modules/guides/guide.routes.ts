import express, { Router, type Request, type RequestHandler } from 'express';
import {
  exchangeIdSchema,
  GUIDE_IMAGE_CONTENT_TYPES,
  GUIDE_IMAGE_MAX_BYTES,
  saveGuideSchema,
  type ExchangeId,
  type SaveGuideInput,
} from '@app/shared';
import { NotFoundError, UnsupportedMediaTypeError } from '../../platform/http/errors.js';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import { isActingAdmin } from '../auth/middleware/admin-access.js';
import type { GuideService } from './guide.service.js';

export interface GuideRouterDependencies {
  readonly service: GuideService;
  readonly requireAuth: RequestHandler;
}

/** A path segment that is not a known exchange is a 404, the same as any other unknown page. */
const exchangeParam = (req: Request): ExchangeId => {
  const parsed = exchangeIdSchema.safeParse(req.params['exchange']);
  if (!parsed.success) throw new NotFoundError('Guide not found');
  return parsed.data;
};

/** Mounted at `/api/guides`. Any signed-in, verified user reads the guide. */
export const createGuidesRouter = ({ service, requireAuth }: GuideRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/:exchange', async (req, res) => {
    const guide = await service.get(exchangeParam(req));
    res.json({ guide });
  });

  return router;
};

// Only the three accepted types are read as a raw body; anything else is left unparsed and
// refused below. The size cap is enforced while reading, so an oversized upload is cut off.
const readImageBody = express.raw({
  type: [...GUIDE_IMAGE_CONTENT_TYPES],
  limit: GUIDE_IMAGE_MAX_BYTES,
});

/** Refuses with 415 a request whose body is not a non-empty image (the raw parser reads only the allowed image types). */
const requireImageBody: RequestHandler = (req, _res, next) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    next(new UnsupportedMediaTypeError('Request body must be a PNG, JPEG or WebP image'));
    return;
  }
  next();
};

/**
 * Mounted at `/api/admin/guides`. Writing a guide, and uploading its screenshots, is admin-only.
 * An upload is an image body (not JSON), so a cross-site form cannot drive it: a browser sends
 * a cross-origin `image/*` request only after a CORS preflight, which only our own site passes.
 */
export const createAdminGuidesRouter = ({
  service,
  requireAuth,
}: GuideRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));

  router.put('/:exchange', requireJsonBody, validateBody(saveGuideSchema), async (req, res) => {
    const admin = currentUser(req);
    const guide = await service.save(
      exchangeParam(req),
      req.body as SaveGuideInput,
      admin.id,
      metaOf(req),
    );
    res.json({ guide });
  });

  router.post('/:exchange/images', readImageBody, requireImageBody, async (req, res) => {
    const admin = currentUser(req);
    const image = await service.addImage(
      exchangeParam(req),
      req.body as Buffer,
      admin.id,
      metaOf(req),
    );
    res.status(201).json({ image });
  });

  return router;
};

/**
 * Mounted at `/api/guide-images`. Signed-in users only: a guide is shown to people who are about
 * to connect an account, not to the open internet.
 */
export const createGuideImagesRouter = ({
  service,
  requireAuth,
}: GuideRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/:id', async (req, res) => {
    // Screenshots that are in no published guide: an admin's, and only one who may act as one.
    const admin = isActingAdmin(currentUser(req));
    const { contentType, data } = await service.getImage(idParam(req), {
      includeUnpublished: admin,
    });
    res
      .type(contentType)
      .set({
        'Content-Length': String(data.length),
        // Private, because it sits behind sign-in, and short: a screenshot an admin removes (say,
        // one that showed too much) must stop being served from browser caches within minutes.
        // An acting admin may be shown a draft that no guide shows, so nothing is kept for them: the next
        // person on the device must not find it in the cache (iron rule S9).
        'Cache-Control': admin ? 'no-store' : 'private, max-age=300',
      })
      .send(data);
  });

  return router;
};
