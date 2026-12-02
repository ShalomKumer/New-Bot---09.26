import type { Types } from 'mongoose';
import type { ExchangeAdapter, ExchangeCredentials } from '../../../exchanges/adapter.js';
import type { Logger } from '../../../platform/logger.js';
import type { Order } from '../../../platform/db/models.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { RealMoneyGate } from '../../connections/network/real-money-gate.js';
import type { MarketReporter } from '../outage/market-reporter.js';
import type { KeyRejectedNotice } from './pause-for-rejected-key.js';

/** An order as the worker reads it (a plain object, with its id). */
export type OrderRecord = Order & { _id: Types.ObjectId };

/**
 * What one step of one order needs while the bot is held: the exchange's adapter, the bot's opened key (in memory for this step only),
 * the logger and the audit log, and the clock. The clock is injected so a test can let time pass without waiting.
 */
export interface ExecutionContext {
  readonly adapter: ExchangeAdapter;
  readonly credentials: ExchangeCredentials;
  /** Names which key `credentials` was opened from (`KeyedCredentials.keyIv`), so a refusal is written only to a bot that still holds it. A test that builds a context by hand may leave it out. */
  readonly keyIv?: string;
  readonly logger: Logger;
  readonly audit: AuditService;
  /** Who may send an order to the REAL market: asked only before an order is sent, never when an order that was already sent is asked about. */
  readonly realMoney: RealMoneyGate;
  readonly now: () => Date;
  /** Where a step says that the exchange of its market did not answer, or that it traded. */
  readonly market: MarketReporter;
  /** How long the bot's lock still has to run, by the real clock (the lock itself is written by the database's). */
  readonly lockMsLeft: () => number;
  /** Tells a bot's owner that the bot was stopped because the exchange refused its key. Never rejects. */
  readonly notifyKeyRejected: KeyRejectedNotice;
}

/** The time of the order's last send: the intent's own time, or - for an order that has none - the time of its signal. */
export const lastSendOf = (order: OrderRecord): Date => order.submittedAt ?? order.signalReceivedAt;

/** From when the "never confirmed" hour of a sent order counts: its last send, or - after its exchange was down - the moment it answered again. */
export const unconfirmedSince = (order: OrderRecord): Date =>
  order.unconfirmedFrom ?? lastSendOf(order);
