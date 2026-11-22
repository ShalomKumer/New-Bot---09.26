import type { RequestHandler } from 'express';
import { botKeySchema, webhookAlertSchema } from '@app/shared';
import { WebhookRefusal } from './webhook-refusal.js';

/** The key a body claims, if it has one in the shape of a strategy key: so a refusal can still say which strategy the alert was meant for. */
const claimedKeyOf = (body: unknown): string | undefined => {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined;
  const parsed = botKeySchema.safeParse((body as Record<string, unknown>)['key']);
  return parsed.success ? parsed.data : undefined;
};

/**
 * Checks the body against the one alert schema and replaces it with the parsed alert. A body that does not fit - a field
 * missing, a placeholder TradingView did not fill in, a field the schema does not know - is refused as `invalid_alert`,
 * and what was wrong is never said to the caller (nor written down: the body holds the secret).
 */
export const validateAlert: RequestHandler = (req, _res, next) => {
  const result = webhookAlertSchema.safeParse(req.body);
  if (!result.success) {
    const key = claimedKeyOf(req.body);
    next(new WebhookRefusal('invalid_alert', key === undefined ? undefined : { key }));
    return;
  }
  req.body = result.data;
  next();
};
