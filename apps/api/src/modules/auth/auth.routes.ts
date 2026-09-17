import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from './auth.schemas.js';
import { createAuthService, type RequestMeta } from './auth.service.js';
import { createRequireAuth } from './auth.middleware.js';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './cookies.js';

const metaOf = (req: Request): RequestMeta => ({
  ip: req.ip,
  userAgent: req.get('user-agent'),
});

const refreshCookieOf = (req: Request): string | undefined =>
  (req.cookies as Record<string, string | undefined> | undefined)?.[REFRESH_COOKIE];

/**
 * Per-route limits on top of the global one. Keyed by IP, so they slow down a
 * single attacker; the per-account lockout in the service handles attackers
 * who rotate addresses. Effectively disabled under test so suites stay
 * deterministic - lockout behaviour is what the tests exercise instead.
 */
const limiter = (env: Env, limit: number, windowMinutes: number) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 100_000 : limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' } },
  });

export const createAuthRouter = ({ env, logger }: { env: Env; logger: Logger }): Router => {
  const service = createAuthService({ env, logger });
  const requireAuth = createRequireAuth(env);
  const router = Router();

  router.post(
    '/register',
    limiter(env, 5, 60),
    requireJsonBody,
    validateBody(registerSchema),
    async (req, res) => {
      const { user, tokens } = await service.register(req.body as RegisterInput, metaOf(req));
      setAuthCookies(res, env, tokens);
      res.status(201).json({ user });
    },
  );

  router.post(
    '/login',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(loginSchema),
    async (req, res) => {
      const { user, tokens } = await service.login(req.body as LoginInput, metaOf(req));
      setAuthCookies(res, env, tokens);
      res.json({ user });
    },
  );

  router.post('/refresh', limiter(env, 60, 15), async (req, res, next) => {
    try {
      const tokens = await service.refresh(refreshCookieOf(req), metaOf(req));
      setAuthCookies(res, env, tokens);
      res.json({ ok: true });
    } catch (error) {
      // Whatever went wrong, the browser must not keep presenting these cookies.
      clearAuthCookies(res, env);
      next(error);
    }
  });

  router.post('/logout', async (req, res) => {
    await service.logout(refreshCookieOf(req), metaOf(req));
    clearAuthCookies(res, env);
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
};
