import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import type { Env } from './platform/env.js';
import type { Logger } from './platform/logger.js';
import { createErrorHandler, notFoundHandler } from './platform/http/error-handler.js';
import {
  createCorsMiddleware,
  createGlobalRateLimit,
  createSecurityHeaders,
} from './platform/security/middleware.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';

export interface AppDependencies {
  readonly env: Env;
  readonly logger: Logger;
  /** Reports database health for the readiness probe. */
  readonly isDatabaseConnected: () => boolean;
}

/**
 * Builds the HTTP application. Everything it needs is injected, so tests can
 * construct an app with their own config and logger without touching process.env.
 *
 * Middleware order matters: identify and rate-limit before parsing a body, so a
 * flood of oversized requests is rejected before we spend work on it.
 */
export const createApp = ({ env, logger, isDatabaseConnected }: AppDependencies): Express => {
  const app = express();

  // Never advertise the framework.
  app.disable('x-powered-by');
  // One proxy hop (load balancer) so client IPs are correct for rate limiting.
  app.set('trust proxy', 1);

  app.use(pinoHttp({ logger }));
  app.use(createSecurityHeaders(env));
  app.use(createCorsMiddleware(env));
  app.use(createGlobalRateLimit(env));

  // A trading API never receives large payloads; cap the body hard.
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/health', createHealthRouter({ isDatabaseConnected }));
  app.use('/api/auth', createAuthRouter({ env, logger }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
};
