import { z } from 'zod';
import { botKeySchema, botSymbolSchema } from './bot.js';
import { signalActionSchema } from './signal.js';

/**
 * The alert TradingView sends to `POST /api/webhooks/tradingview` (docs/engine.md, "The alert contract").
 * One schema builds both sides: it is what the route accepts, and `buildAlertMessage` below makes the text
 * the operator pastes into the alert from it, so the two cannot drift apart.
 */

/** How old an alert may be when it arrives. A signal older than this is a replay or a stuck queue, not a trade to make. */
export const ALERT_MAX_AGE_MS = 5 * 60_000;

/** How far ahead of our clock an alert's own time may be: a small skew between two machines, nothing more. */
export const ALERT_MAX_AHEAD_MS = 60_000;

/** The secret as the strategy shows it once: 32 random bytes in base64url are 43 characters; the bounds leave room and stop a huge value. */
export const webhookSecretSchema = z.string().min(16).max(128);

/**
 * The price as TradingView writes `{{close}}`: a plain decimal string above zero. It stays a string end to end
 * (money is never a `Number`), and an exponent, a sign or a space is refused rather than guessed at.
 */
export const alertPriceSchema = z
  .string()
  .max(32)
  .regex(/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/, 'must be a plain decimal number')
  .refine((value) => /[1-9]/.test(value), 'must be above zero');

/** The alert's own moment as `{{timenow}}` writes it: UTC with a `Z`, e.g. 2026-11-22T10:00:05Z. */
export const alertTimeSchema = z.string().max(40).datetime();

export const webhookAlertSchema = z
  .object({
    key: botKeySchema,
    secret: webhookSecretSchema,
    action: signalActionSchema,
    ticker: botSymbolSchema,
    price: alertPriceSchema,
    time: alertTimeSchema,
  })
  .strict();
export type WebhookAlert = z.infer<typeof webhookAlertSchema>;

/**
 * What TradingView fills in. Every field of the alert but the two the operator owns (`key`, `secret`) has its
 * placeholder here, and the type makes a new field of the schema fail to compile until it has one.
 * `{{strategy.order.action}}` exists only in the alerts of a Pine strategy, not of an indicator.
 */
export const ALERT_PLACEHOLDERS = {
  action: '{{strategy.order.action}}',
  ticker: '{{ticker}}',
  price: '{{close}}',
  time: '{{timenow}}',
} as const satisfies Record<Exclude<keyof WebhookAlert, 'key' | 'secret'>, string>;

/** The message to paste into the alert's "Message" box, for one strategy: its key and its secret, and TradingView's placeholders for the rest. */
export const buildAlertMessage = (key: string, secret: string): string =>
  JSON.stringify({ key, secret, ...ALERT_PLACEHOLDERS }, null, 2);

/** Every reason the webhook refuses an alert. The security log writes one of these, and only one of these, as the reason. */
export const WEBHOOK_REFUSAL_REASONS = [
  'ip_not_allowed',
  'body_too_large',
  'not_json',
  'invalid_alert',
  'unknown_strategy',
  'wrong_secret',
  'strategy_not_active',
  'symbol_mismatch',
  'alert_too_old',
  'alert_in_future',
] as const;
export const webhookRefusalReasonSchema = z.enum(WEBHOOK_REFUSAL_REASONS);
export type WebhookRefusalReason = z.infer<typeof webhookRefusalReasonSchema>;

/** Whether an alert's own time is acceptable against the clock: `ok`, or why not. Both limits are inclusive. */
export const checkAlertFreshness = (
  alertTime: Date,
  now: Date,
): 'ok' | 'alert_too_old' | 'alert_in_future' => {
  const age = now.getTime() - alertTime.getTime();
  // An unreadable time (NaN) is never fresh: every comparison below would be false and it would pass.
  if (Number.isNaN(age)) return 'alert_too_old';
  if (age > ALERT_MAX_AGE_MS) return 'alert_too_old';
  if (-age > ALERT_MAX_AHEAD_MS) return 'alert_in_future';
  return 'ok';
};
