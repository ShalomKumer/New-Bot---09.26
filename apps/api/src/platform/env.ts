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

  /**
   * Where the browser app lives. The ONLY place OAuth callbacks may redirect
   * to - never a value from the request, which is how open redirects happen.
   * Must be one of CORS_ORIGINS (enforced below).
   */
  WEB_APP_URL: z.string().url(),

  /**
   * Google sign-in. All three or none: a half-configured provider must fail at
   * boot, not at the first login attempt. Required in production.
   */
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_REDIRECT_URI: z.string().url().optional(),

  /**
   * Switches Binance on. The only value there is `testnet`: the real exchange needs a check this
   * build does not have (see docs/binance-adapter.md), so it cannot be named here at all. Unset
   * keeps Binance off - every key is refused with 503. Not allowed in production.
   */
  BINANCE_NETWORK: z.enum(['testnet']).optional(),

  /**
   * The addresses TradingView sends webhook alerts from (it publishes four; docs/engine.md, "The alert
   * contract"), comma-separated. Only these may reach `/api/webhooks/tradingview`. Unset or empty switches
   * the check off, which only development and the tests may do: production refuses to boot without it.
   * It reads `req.ip`, so `trust proxy` must equal the real number of proxies in front of the API (a
   * stage-7 deploy check).
   */
  TRADINGVIEW_WEBHOOK_IPS: z
    .string()
    .transform(commaSeparated)
    .pipe(z.array(z.string().ip()))
    .optional(),
});

const GOOGLE_KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'] as const;

/** The origin (scheme, host and port) of a URL, or null when it is not a URL. */
const originOf = (url: string): string | null => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/** Cross-field rules that a single Zod field cannot express. */
const envSchemaWithRules = envSchema.superRefine((env, ctx) => {
  const allowedOrigins = env.CORS_ORIGINS.map(originOf);
  if (!allowedOrigins.includes(originOf(env.WEB_APP_URL))) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['WEB_APP_URL'],
      message: 'must be one of the origins listed in CORS_ORIGINS',
    });
  }

  // Production must never run on a test exchange: keys saved there would be checked against the
  // wrong exchange, and orders would go to play money.
  if (env.NODE_ENV === 'production' && env.BINANCE_NETWORK !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['BINANCE_NETWORK'],
      message: 'is not allowed in production: only the Binance testnet is built so far',
    });
  }

  // An empty allowlist means "accept alerts from anywhere": fine on a developer's machine, never in production.
  if (
    env.NODE_ENV === 'production' &&
    (env.TRADINGVIEW_WEBHOOK_IPS === undefined || env.TRADINGVIEW_WEBHOOK_IPS.length === 0)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['TRADINGVIEW_WEBHOOK_IPS'],
      message: 'is required in production',
    });
  }

  const present = GOOGLE_KEYS.filter((key) => env[key] !== undefined);
  if (present.length === 0 && env.NODE_ENV === 'production') {
    for (const key of GOOGLE_KEYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: 'is required in production',
      });
    }
  } else if (present.length > 0 && present.length < GOOGLE_KEYS.length) {
    for (const key of GOOGLE_KEYS) {
      if (env[key] === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: 'is required when any GOOGLE_* variable is set',
        });
      }
    }
  }
});

export type Env = Readonly<z.infer<typeof envSchema>>;

export interface GoogleOAuthConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
}

/** The Google provider settings, or null when sign-in with Google is not configured. */
export const googleOAuthConfig = (env: Env): GoogleOAuthConfig | null => {
  if (
    env.GOOGLE_CLIENT_ID === undefined ||
    env.GOOGLE_CLIENT_SECRET === undefined ||
    env.GOOGLE_REDIRECT_URI === undefined
  ) {
    return null;
  }
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI,
  };
};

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
    case z.ZodIssueCode.custom:
      // Custom messages are static strings written in this file, never derived
      // from the input - so they are safe to surface.
      return `${name}: ${issue.message}`;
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
  const result = envSchemaWithRules.safeParse(source);

  if (!result.success) {
    throw new EnvValidationError(result.error.issues.map(describeIssue));
  }

  return Object.freeze(result.data);
};
