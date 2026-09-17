import { z } from 'zod';

/** AES-256 requires a 32-byte key. */
const ENCRYPTION_KEY_BYTES = 32;

/** Split a comma-separated env value into trimmed, non-empty entries. */
const commaSeparated = (value: string): string[] =>
  value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

/**
 * Every environment variable the API needs, with no unsafe fallbacks.
 * Security rule: secrets never get a default value. A missing secret must stop
 * the process, not silently downgrade it to a development placeholder.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  PORT: z.coerce.number().int().positive().max(65535).default(3000),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  /**
   * Explicit allowlist of browser origins. Deliberately required: an empty or
   * missing value must fail loudly rather than fall back to "allow everything",
   * which is what went wrong in the previous version of this platform.
   */
  CORS_ORIGINS: z
    .string()
    .transform(commaSeparated)
    .pipe(z.array(z.string().url()).min(1, 'at least one origin is required')),

  /** MongoDB connection string. No default - a wrong database is worse than none. */
  MONGODB_URI: z
    .string()
    .min(1)
    .refine(
      (uri) => uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://'),
      'must start with mongodb:// or mongodb+srv://',
    ),

  /**
   * Master key for encrypting exchange API credentials at rest.
   * Base64-encoded 32 bytes (AES-256). Generate with:
   *   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   */
  ENCRYPTION_KEY: z
    .string()
    .min(1)
    .refine(
      (value) => Buffer.from(value, 'base64').length === ENCRYPTION_KEY_BYTES,
      `must be base64 that decodes to exactly ${ENCRYPTION_KEY_BYTES} bytes`,
    ),

  /**
   * Signs access tokens. At least 32 characters of real randomness - a short or
   * guessable value lets anyone forge a session for any user. No default. Generate:
   *   node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
   */
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
});

export type Env = Readonly<z.infer<typeof envSchema>>;

export class EnvValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

/**
 * Turn a validation issue into a message that describes the PROBLEM only.
 *
 * Zod's own messages embed the rejected value (for example
 * `received 'my-secret'`), which would write that value into crash logs. So we
 * build every message ourselves from the issue code, and fall back to a bare
 * "is invalid" for anything we do not explicitly recognise. Whitelisting like
 * this means a future Zod version cannot introduce a new leak.
 */
const describeIssue = (issue: z.ZodIssue): string => {
  const name = issue.path.join('.') || '(root)';

  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      // `received` here is a type name ("undefined", "nan"), never the value.
      return issue.received === 'undefined'
        ? `${name}: is required`
        : `${name}: must be of type ${issue.expected}`;
    case z.ZodIssueCode.invalid_enum_value:
      return `${name}: must be one of: ${issue.options.join(', ')}`;
    case z.ZodIssueCode.invalid_string:
      return `${name}: must be a valid ${String(issue.validation)}`;
    case z.ZodIssueCode.too_small:
      return `${name}: must have at least ${String(issue.minimum)}`;
    case z.ZodIssueCode.too_big:
      return `${name}: must be at most ${String(issue.maximum)}`;
    case z.ZodIssueCode.not_multiple_of:
      return `${name}: must be a whole number`;
    default:
      return `${name}: is invalid`;
  }
};

/**
 * Validate raw environment values.
 *
 * Throws `EnvValidationError` listing variable NAMES and what is wrong with them.
 * It never includes the offending values, so a crash log can't leak a secret.
 */
export const parseEnv = (source: NodeJS.ProcessEnv): Env => {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    throw new EnvValidationError(result.error.issues.map(describeIssue));
  }

  return Object.freeze(result.data);
};
