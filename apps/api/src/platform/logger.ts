import { pino, type Logger } from 'pino';
import type { Env } from './env.js';

/**
 * Anything that could carry a credential is scrubbed before it reaches a log file.
 * Exchange API keys and auth tokens must never be written to disk, even by accident.
 */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'password',
  'currentPassword',
  'newPassword',
  'passwordHash',
  'apiKey',
  'apiSecret',
  'secretKey',
  'token',
  'refreshToken',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.apiKey',
  '*.apiSecret',
  '*.secretKey',
  '*.token',
  '*.refreshToken',
  // Nested one level further: an error object wrapping a failed HTTP call
  // (e.g. a future exchange adapter's client) commonly echoes the request it
  // made at `err.config`/`err.response.config` - catch credentials there too.
  '*.*.apiKey',
  '*.*.apiSecret',
];

export const createLogger = (env: Env): Logger =>
  pino({
    level: env.LOG_LEVEL,
    redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
    formatters: {
      level: (label) => ({ level: label }),
    },
  });

export type { Logger };
