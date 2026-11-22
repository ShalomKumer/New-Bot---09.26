import type { Types } from 'mongoose';
import type { WebhookAlert } from '@app/shared';
import { isDuplicateKeyOn } from '../../platform/db/mongo-errors.js';
import { SignalModel } from '../signals/signal.model.js';

/**
 * The fingerprint of an alert: the strategy, the action and the alert's own moment. The moment is written the same way
 * whatever way TradingView formatted it, so the same alert cannot get two keys. The unique index on it is what makes a
 * retried or replayed alert write nothing twice.
 */
export const dedupeKeyOf = (strategyId: Types.ObjectId | string, alert: WebhookAlert): string =>
  `${String(strategyId)}:${alert.action}:${new Date(alert.time).toISOString()}`;

/** The alert as it is kept, for a dispute: everything TradingView sent except the secret. */
export const storedAlertOf = (alert: WebhookAlert): Omit<WebhookAlert, 'secret'> => {
  const { secret: _secret, ...rest } = alert;
  return rest;
};

/**
 * Writes the alert as one `pending` signal and nothing else (no exchange call, no fan-out: the worker does those). Returns
 * `recorded`, or `duplicate` when the same alert was already written - which the caller answers like a success, so
 * TradingView does not send it again.
 */
export const recordSignal = async (
  strategy: { readonly _id: Types.ObjectId; readonly symbol: string },
  alert: WebhookAlert,
  receivedAt: Date,
): Promise<'recorded' | 'duplicate'> => {
  try {
    await SignalModel.create({
      botId: strategy._id,
      action: alert.action,
      symbol: strategy.symbol,
      price: alert.price,
      dedupeKey: dedupeKeyOf(strategy._id, alert),
      rawPayload: storedAlertOf(alert),
      receivedAt,
    });
    return 'recorded';
  } catch (error) {
    if (isDuplicateKeyOn(error, 'dedupeKey')) return 'duplicate';
    throw error;
  }
};
