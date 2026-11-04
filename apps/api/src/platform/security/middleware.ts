import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import type { Env } from '../env.js';
import { createCorsOptions } from './cors.js';

/** Standard hardening headers. HSTS is only meaningful once we are behind HTTPS. */
export const createSecurityHeaders = (env: Env): RequestHandler =>
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    hsts:
      env.NODE_ENV === 'production'
        ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
        : false,
  });

/** The CORS middleware built from the environment's allow-list. */
export const createCorsMiddleware = (env: Env): RequestHandler => cors(createCorsOptions(env));

/**
 * Baseline limiter for the whole API. Sensitive routes (login, webhook) get their
 * own stricter limiter on top of this one when they are built.
 */
export const createGlobalRateLimit = (env: Env): RequestHandler =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 10_000 : 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' } },
  });
