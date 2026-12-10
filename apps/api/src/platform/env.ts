import { describeIssue, EnvValidationError } from './env/errors.js';
import { envSchemaWithRules } from './env/rules.js';
import type { Env } from './env/schema.js';

// The entry the rest of the API imports from: the schema, its rules, its errors and the Google settings live in `env/`.
export { envSchema, type Env } from './env/schema.js';
export { EnvValidationError } from './env/errors.js';
export { googleOAuthConfig, type GoogleOAuthConfig } from './env/google.js';
export { sesConfig, type SesConfig } from './env/mail.js';
export { botCheckSettings, type BotCheckSettings } from './env/bot-check.js';
export { backupSettings, type BackupSettings } from './env/backup.js';

/**
 * Validate raw environment values.
 *
 * Throws `EnvValidationError` listing variable NAMES and what is wrong with them.
 * It never includes the offending values, so a crash log can't leak a secret.
 */
export const parseEnv = (source: NodeJS.ProcessEnv): Env => {
  const result = envSchemaWithRules.safeParse(source);

  if (!result.success) {
    throw new EnvValidationError(result.error.issues.map(describeIssue));
  }

  return Object.freeze(result.data);
};
