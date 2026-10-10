import { Router, type RequestHandler } from 'express';
import { currentUser } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { toPublicUser } from '../auth/auth.service.js';
import { metaOf } from '../auth/request-meta.js';
import { acceptLegalSchema, type AcceptLegalInput } from './legal.schemas.js';
import type { LegalService } from './legal.service.js';

export interface LegalRouterDependencies {
  readonly service: LegalService;
  /** Signed in only: a person whose email is not verified yet must be able to accept too. */
  readonly requireAuth: RequestHandler;
}

export const createLegalRouter = ({ service, requireAuth }: LegalRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.post('/accept', requireJsonBody, validateBody(acceptLegalSchema), async (req, res) => {
    const user = currentUser(req);
    const updated = await service.acceptAccountDocuments(
      user.id,
      req.body as AcceptLegalInput,
      'accept',
      metaOf(req),
    );
    res.json({ user: toPublicUser(updated) });
  });

  return router;
};
