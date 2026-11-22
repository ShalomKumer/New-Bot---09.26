import express, { type RequestHandler } from 'express';
import { ALERT_BODY_LIMIT } from './webhook.constants.js';
import { WebhookRefusal } from './webhook-refusal.js';

/** True for the error a body parser raises when the body is over its limit. */
const isTooLarge = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { type?: unknown }).type === 'entity.too.large';

/**
 * The webhook's own JSON parser. The route is mounted before the app's global parser (so the global per-address limiter
 * does not apply to it), which means it must read its own body, with the same 100 kb cap.
 *
 * TradingView sends `application/json` only when the message is valid JSON, and `text/plain` otherwise (checked
 * against its documentation, 2026-11-22), so a body of any other type is refused as "not JSON" without being read.
 * A parse error is turned into a refusal here and its text is dropped: the parser's message can quote a piece of the body,
 * and the body holds the secret.
 */
export const createAlertBodyParser = (): RequestHandler => {
  const parse = express.json({ limit: ALERT_BODY_LIMIT, type: 'application/json', strict: true });
  return (req, res, next) => {
    if (!req.is('application/json')) {
      next(new WebhookRefusal('not_json'));
      return;
    }
    parse(req, res, (error?: unknown) => {
      if (error !== undefined) {
        next(new WebhookRefusal(isTooLarge(error) ? 'body_too_large' : 'not_json'));
        return;
      }
      next();
    });
  };
};
