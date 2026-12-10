import { pino, type DestinationStream, type Logger } from 'pino';
import type { Env } from './env.js';

/**
 * Anything that could carry a credential is scrubbed before it reaches a log file.
 * Exchange API keys and auth tokens must never be written to disk, even by accident.
 */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  // The proof of a bot check (docs/bot-check.md): good once, for a few minutes, and no business in a log.
  'req.headers["x-bot-check"]',
  'res.headers["set-cookie"]',
  // A redirect's target: the start of a Google sign-in redirects to a URL that carries the state, the
  // nonce and the PKCE challenge of that sign-in.
  'res.headers.location',
  'password',
  'currentPassword',
  'newPassword',
  'passwordHash',
  'twoFactorCode',
  'twoFactorSecret',
  'twoFactorBackupCodes',
  'backupCodes',
  'otpauthUrl',
  'apiKey',
  'apiSecret',
  'secretKey',
  // A strategy's webhook secret - the field of an inbound alert, and of a freshly made or rotated secret.
  'secret',
  'webhookSecret',
  'token',
  'refreshToken',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.twoFactorCode',
  '*.twoFactorSecret',
  '*.twoFactorBackupCodes',
  '*.backupCodes',
  '*.otpauthUrl',
  '*.apiKey',
  '*.apiSecret',
  '*.secretKey',
  '*.secret',
  '*.webhookSecret',
  '*.*.secret',
  '*.*.webhookSecret',
  '*.token',
  '*.refreshToken',
  // Nested one level further: an error object wrapping a failed HTTP call
  // (e.g. a future exchange adapter's client) commonly echoes the request it
  // made at `err.config`/`err.response.config` - catch credentials there too.
  '*.*.apiKey',
  '*.*.apiSecret',
];

/** `destination` is for tests that read what would have been written; production writes to stdout. */
export const createLogger = (env: Env, destination?: DestinationStream): Logger =>
  pino(
    {
      level: env.LOG_LEVEL,
      redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
      formatters: {
        level: (label) => ({ level: label }),
      },
    },
    destination,
  );

export type { Logger };
