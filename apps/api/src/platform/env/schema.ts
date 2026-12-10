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
    .pipe(
      z
        .array(
          z
            .string()
            .url()
            // `localhost:3000` and `data:,x` are URLs too, and the origin of such a one is the string "null" - the origin a sandboxed page or a
            // data: page sends. It must never reach the list, where it would be allowed with credentials.
            .refine(
              (origin) => /^https?:\/\//i.test(origin),
              'every origin must be an http or https address',
            ),
        )
        .min(1, 'at least one origin is required'),
    )
    // An origin is a scheme, a host and a port: what a browser sends in `Origin`. An entry written with a trailing slash or a path
    // is read as its origin, so it cannot pass validation here and then match no request at all.
    .transform((origins) => origins.map((origin) => new URL(origin).origin)),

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
   * Switches the Binance TESTNET on - the play-money exchange - and nothing else: the real exchange has its own switch below. Unset keeps
   * the testnet off - every key for it is refused with 503. Not allowed in production unless `ALLOW_TESTNET_IN_PRODUCTION` is true too.
   */
  BINANCE_NETWORK: z.enum(['testnet']).optional(),

  /**
   * Switches the REAL Binance exchange on, production only (docs/engine.md, 2026-11-25). It makes the adapter of the real market exist: a bot of
   * that market can be asked about and its submitted orders resolved. It does NOT say whether anyone may send an order there - that is
   * `REAL_MONEY_OPEN` below, and turning that one off is the kill switch (nothing new goes out, what was sent is still asked about). The testnet
   * switch above stays: a person who does not ask for the real exchange is on the testnet.
   */
  BINANCE_MAINNET: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  /**
   * Opens the real exchange to every person of the site (docs/engine.md, "Decided with the user (2026-12-09, the plan of `feature/web-mainnet`)"):
   * with it on, a person with two-factor turned on may connect a real key (the password and a code with each key) and have orders sent there.
   * Needs `BINANCE_MAINNET=true`. Off - the default - is the kill switch: no key is accepted for the real market and every order of it that has
   * not been sent is skipped, while what was already sent is still asked about. It replaces `REAL_MONEY_OWNER_ID`, which named ONE account.
   */
  REAL_MONEY_OPEN: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  /**
   * RETIRED: the variable that named the one account that could use the real exchange. It is kept in the schema only so that a server whose
   * environment file still holds it stops at boot with a message that names it (see the rules), instead of ignoring it in silence and leaving
   * the person who wrote it believing the real exchange is open to them alone. Its value is never read and never written anywhere.
   */
  REAL_MONEY_OWNER_ID: z.string().optional(),

  /**
   * Lets a PUBLIC server run on the Binance testnet: `BINANCE_NETWORK=testnet` is refused in production unless this is `true`, so the
   * play-money exchange is never reached by an oversight. The server that opens to the public before the real exchange is built sets
   * both (docs/deploy.md); the branch that builds the real exchange replaces this switch.
   */
  ALLOW_TESTNET_IN_PRODUCTION: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  /**
   * How many proxies stand between the internet and this API (`trust proxy`). The webhook's address check and the limits read the
   * caller's address from it: too high and anyone can forge the address of TradingView, too low and every caller looks like the proxy.
   * Required in production, where nobody may leave it to a default; elsewhere unset means one hop.
   */
  TRUST_PROXY_HOPS: z
    .enum(['0', '1', '2', '3'])
    .transform((value) => Number(value))
    .optional(),

  /**
   * Email delivery through Amazon SES (docs/deploy.md). All four or none: a half-configured provider must fail at boot, not at the
   * first mail. Required in production, where the console mailer refuses to exist; elsewhere none of them means the mails are written
   * to the log. The names carry `SES_` so a shell that has AWS variables for another purpose is never read as these. `MAIL_FROM` is an
   * address of a domain verified in SES; the key belongs to an IAM user that may send mail and nothing else.
   */
  MAIL_FROM: z.string().email().optional(),
  SES_REGION: z
    .string()
    .regex(/^[a-z]{2}(-[a-z]+)+-\d$/)
    .optional(),
  SES_ACCESS_KEY_ID: z
    .string()
    .regex(/^[A-Z0-9]{16,128}$/)
    .optional(),
  SES_SECRET_ACCESS_KEY: z.string().min(20).optional(),

  /**
   * The check that keeps bots out of the public forms: Cloudflare Turnstile (docs/bot-check.md). Both or neither: a half-configured check
   * must fail at boot, not at the first visitor. Required in production; elsewhere neither means the check is off, so a development
   * machine and the tests need no Cloudflare account. The site key is public (the page asks for it); the secret key never leaves
   * the server. Cloudflare publishes dummy pairs for trying it out; they are not secrets either.
   */
  TURNSTILE_SITE_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{20,100}$/)
    .optional(),
  TURNSTILE_SECRET_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{20,100}$/)
    .optional(),

  /**
   * The daily second copy of the database (docs/database.md, "Backups"): a bucket in Amazon S3, the IAM user that may only PUT into it, and the
   * PUBLIC key of the age pair the copy is sealed to - the private half never reaches the server, so the server can write copies and never
   * read one. All five or none; required in production; elsewhere none means no copy is made (a development machine and the tests).
   * The bucket name has no dots (a dotted name breaks the https name of the bucket).
   */
  BACKUP_S3_BUCKET: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
    .optional(),
  BACKUP_S3_REGION: z
    .string()
    .regex(/^[a-z]{2}(-[a-z]+)+-\d$/)
    .optional(),
  BACKUP_ACCESS_KEY_ID: z
    .string()
    .regex(/^[A-Z0-9]{16,128}$/)
    .optional(),
  BACKUP_SECRET_ACCESS_KEY: z.string().min(20).optional(),
  BACKUP_AGE_RECIPIENT: z
    .string()
    .regex(/^age1[a-z0-9]{58}$/)
    .optional(),

  /**
   * The addresses TradingView sends webhook alerts from (it publishes four; docs/engine.md, "The alert
   * contract"), comma-separated. Only these may reach `/api/webhooks/tradingview`. Unset or empty switches
   * the check off, which only development and the tests may do: production refuses to boot without it.
   * It reads `req.ip`, so `trust proxy` must equal the real number of proxies in front of the API
   * (`TRUST_PROXY_HOPS`, required in production).
   */
  TRADINGVIEW_WEBHOOK_IPS: z
    .string()
    .transform(commaSeparated)
    .pipe(z.array(z.string().ip()))
    .optional(),

  /**
   * The secret address of a monitoring service outside the server (docs/deploy.md, "Monitoring"): the API asks for it every few
   * minutes while nothing is wrong, and the service alerts when the asking stops. Unset means no outside monitor. Https only.
   */
  OPS_HEARTBEAT_URL: z
    .string()
    .url()
    .refine((url) => url.startsWith('https://'), 'must be an https address')
    .optional(),
});

export type Env = Readonly<z.infer<typeof envSchema>>;
