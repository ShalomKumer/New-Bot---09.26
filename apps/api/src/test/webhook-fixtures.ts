import { Types } from 'mongoose';
import type { BotStatus, WebhookAlert } from '@app/shared';
import { encryptSecret, loadEncryptionKey } from '../platform/crypto/secret-box.js';
import type { Env } from '../platform/env.js';
import { webhookSecretContext } from '../modules/bots/bot.helpers.js';
import { BotModel } from '../modules/bots/bot.model.js';

/** The secret of the strategies `makeStrategy` writes: long and random-looking, like the real ones, and easy to search a log for. */
export const WEBHOOK_SECRET = 'wh-secret-SENTINEL-k3J9xQ2mZ8vB1nL5pR7tY4wA6cE0';

export interface StrategyFixtureOptions {
  readonly key?: string;
  readonly symbol?: string;
  readonly status?: BotStatus;
  readonly secret?: string;
}

/** A strategy written straight to the database with a webhook secret sealed the way the product seals it (under its own id). */
export const makeStrategy = async (env: Env, options: StrategyFixtureOptions = {}) => {
  const _id = new Types.ObjectId();
  return BotModel.create({
    _id,
    key: options.key ?? 'ichimoku-ada-usdt-4h',
    name: 'Ichimoku ADA 4h',
    symbol: options.symbol ?? 'ADAUSDT',
    timeframe: '4h',
    status: options.status ?? 'active',
    createdBy: new Types.ObjectId(),
    webhookSecretEncrypted: encryptSecret(
      loadEncryptionKey(env.ENCRYPTION_KEY),
      options.secret ?? WEBHOOK_SECRET,
      webhookSecretContext(_id.toString()),
    ),
  });
};

/** A valid alert for the default strategy, as TradingView would have filled it in right now. Override any field. */
export const alertBody = (overrides: Partial<Record<keyof WebhookAlert, unknown>> = {}) => ({
  key: 'ichimoku-ada-usdt-4h',
  secret: WEBHOOK_SECRET,
  action: 'buy',
  ticker: 'ADAUSDT',
  price: '0.45120',
  time: new Date().toISOString(),
  ...overrides,
});

/** An ISO time `offsetMs` from now. */
export const isoAt = (offsetMs: number): string => new Date(Date.now() + offsetMs).toISOString();
