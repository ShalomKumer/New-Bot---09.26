import type { CorsOptions } from 'cors';
import type { Env } from '../env.js';

/**
 * Decide whether a browser origin may talk to this API.
 *
 * A request with no `Origin` header is not a cross-origin browser request
 * (server-to-server calls, health checks, curl) so CORS does not apply to it -
 * those are gated by authentication, not by this check.
 */
export const isOriginAllowed = (
  allowlist: readonly string[],
  origin: string | undefined,
): boolean => {
  if (origin === undefined) return true;
  return allowlist.includes(origin);
};

/** The CORS options: only the listed origins, with credentials, for the methods the API uses. */
export const createCorsOptions = (env: Env): CorsOptions => ({
  origin: (origin, callback) => {
    if (isOriginAllowed(env.CORS_ORIGINS, origin)) {
      callback(null, true);
      return;
    }
    callback(new Error('Origin not allowed'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  maxAge: 600,
});
