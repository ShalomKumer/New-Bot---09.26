import { z } from 'zod';
import { isAgeRecipient } from './backup.js';
import { envSchema } from './schema.js';

const GOOGLE_KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'] as const;
const MAIL_KEYS = [
  'MAIL_FROM',
  'SES_REGION',
  'SES_ACCESS_KEY_ID',
  'SES_SECRET_ACCESS_KEY',
] as const;
const BOT_CHECK_KEYS = ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'] as const;
const BACKUP_KEYS = [
  'BACKUP_S3_BUCKET',
  'BACKUP_S3_REGION',
  'BACKUP_ACCESS_KEY_ID',
  'BACKUP_SECRET_ACCESS_KEY',
  'BACKUP_AGE_RECIPIENT',
] as const;

/** The origin (scheme, host and port) of a URL, or null when it is not a URL. */
const originOf = (url: string): string | null => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/** Whether a URL is a well-formed https address. */
const isHttps = (url: string): boolean => {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
};

/** Cross-field rules that a single Zod field cannot express. */
export const envSchemaWithRules = envSchema.superRefine((env, ctx) => {
  const allowedOrigins = env.CORS_ORIGINS.map(originOf);
  if (!allowedOrigins.includes(originOf(env.WEB_APP_URL))) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['WEB_APP_URL'],
      message: 'must be one of the origins listed in CORS_ORIGINS',
    });
  }

  // Production must never run on a test exchange by an oversight: keys saved there would be checked against the
  // wrong exchange, and orders would go to play money. A public server that is meant to says so in a variable of its own.
  if (
    env.NODE_ENV === 'production' &&
    env.BINANCE_NETWORK !== undefined &&
    !env.ALLOW_TESTNET_IN_PRODUCTION
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['BINANCE_NETWORK'],
      message:
        'is not allowed in production unless ALLOW_TESTNET_IN_PRODUCTION is true: only the Binance testnet is built so far',
    });
  }

  // Real money is switched on in production and nowhere else: a development machine, a test and a rehearsal can never reach the real exchange.
  if (env.BINANCE_MAINNET && env.NODE_ENV !== 'production') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['BINANCE_MAINNET'],
      message:
        'is allowed only in production: the real exchange is never switched on anywhere else',
    });
  }
  if (env.REAL_MONEY_OPEN && !env.BINANCE_MAINNET) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['REAL_MONEY_OPEN'],
      message: 'needs BINANCE_MAINNET=true: there is no real exchange to open otherwise',
    });
  }
  // The variable that named ONE account was retired on 2026-12-09: a line left in a server's file would be ignored, and whoever wrote it
  // would think the real exchange is the owner's alone. The boot says so instead, and the value is never printed.
  if (env.REAL_MONEY_OWNER_ID !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['REAL_MONEY_OWNER_ID'],
      message:
        'was replaced by REAL_MONEY_OPEN, which opens the real exchange to every person: delete this line',
    });
  }

  if (env.NODE_ENV === 'production') {
    // The number of proxies is a fact about the server, never a default: a wrong one forges or refuses the webhook's callers.
    if (env.TRUST_PROXY_HOPS === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['TRUST_PROXY_HOPS'],
        message: 'is required in production: the number of proxies in front of the API',
      });
    }

    // HTTPS only (iron rule S2): every address the site gives out or accepts is https, so a cookie marked Secure and a link in a mail
    // never meet a page that is not.
    if (!isHttps(env.WEB_APP_URL)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['WEB_APP_URL'],
        message: 'must be https in production',
      });
    }
    if (!env.CORS_ORIGINS.every(isHttps)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGINS'],
        message: 'every origin must be https in production',
      });
    }
    if (env.GOOGLE_REDIRECT_URI !== undefined && !isHttps(env.GOOGLE_REDIRECT_URI)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GOOGLE_REDIRECT_URI'],
        message: 'must be https in production',
      });
    }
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

  // The mail provider: all four or none, and production has no way to send without it (the console mailer refuses to exist there).
  const mailPresent = MAIL_KEYS.filter((key) => env[key] !== undefined);
  if (mailPresent.length === 0 && env.NODE_ENV === 'production') {
    for (const key of MAIL_KEYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: 'is required in production',
      });
    }
  } else if (mailPresent.length > 0 && mailPresent.length < MAIL_KEYS.length) {
    for (const key of MAIL_KEYS) {
      if (env[key] === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: 'is required when any mail variable is set',
        });
      }
    }
  }

  // The bot check: both keys or neither, and a public server never runs without it (iron rule S7).
  const botCheckPresent = BOT_CHECK_KEYS.filter((key) => env[key] !== undefined);
  if (botCheckPresent.length === 0 && env.NODE_ENV === 'production') {
    for (const key of BOT_CHECK_KEYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: 'is required in production',
      });
    }
  } else if (botCheckPresent.length > 0 && botCheckPresent.length < BOT_CHECK_KEYS.length) {
    for (const key of BOT_CHECK_KEYS) {
      if (env[key] === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: 'is required when any TURNSTILE_* variable is set',
        });
      }
    }
  }

  // The second copy of the database: all five or none, and a public server never runs without it (iron rule S8).
  const backupPresent = BACKUP_KEYS.filter((key) => env[key] !== undefined);
  if (backupPresent.length === 0 && env.NODE_ENV === 'production') {
    for (const key of BACKUP_KEYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: 'is required in production',
      });
    }
  } else if (backupPresent.length > 0 && backupPresent.length < BACKUP_KEYS.length) {
    for (const key of BACKUP_KEYS) {
      if (env[key] === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: 'is required when any BACKUP_* variable is set',
        });
      }
    }
  }

  if (env.BACKUP_AGE_RECIPIENT !== undefined && !isAgeRecipient(env.BACKUP_AGE_RECIPIENT)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['BACKUP_AGE_RECIPIENT'],
      message: 'is not a valid age public key (its checksum does not match)',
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
