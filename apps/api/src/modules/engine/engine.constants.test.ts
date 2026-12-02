import { describe, expect, it } from 'vitest';
import { ORDER_DEADLINE_MS } from '../../exchanges/binance/binance-orders.js';
import { RECV_WINDOW_MS } from '../../exchanges/binance/binance-http.js';
import {
  BOT_LOCK_MS,
  LOCK_MARGIN_BEFORE_SEND_MS,
  NOT_FOUND_PROOF_MS,
  DOWN_CHECK_EVERY_MS,
  DOWN_SLOW_CHECK_EVERY_MS,
  ORDER_MAX_EXCHANGE_FAILURES,
  ORDER_VALIDITY_MS,
  SIGNAL_LOCK_MS,
  SIGNAL_REQUEUE_DELAY_MS,
  OUTAGE_RETRY_DELAYS_MS,
  OUTAGE_SAME_SERIES_WITHIN_MS,
  OUTAGE_TRIES,
  PROBE_CLAIM_MS,
  TROUBLE_REPORT_GRACE_MS,
  UNCONFIRMED_AFTER_MS,
  MONITOR_CHECKS_PER_MINUTE,
  MONITOR_CHECK_EVERY_MS,
  MONITOR_TICK_MS,
} from './engine.constants.js';

/** The relations the engine's safety rests on: moving one number on its own can break a rule another number depends on. */
describe('the relations between the engine numbers', () => {
  it('trusts "the exchange has no such order" only after no request can still arrive', () => {
    // A request that timed out may have reached the matching engine; after the deadline plus the window the exchange accepts a signed
    // request in, it can no longer arrive. Only then may the same id be sent again.
    expect(NOT_FOUND_PROOF_MS).toBeGreaterThan(ORDER_DEADLINE_MS + RECV_WINDOW_MS);
  });

  it('holds a bot longer than the exchange calls of one step can take together', () => {
    // rules, balance, the order, and the question about it: four calls of at most the order deadline each.
    expect(BOT_LOCK_MS).toBeGreaterThan(4 * ORDER_DEADLINE_MS);
  });

  it('sends only under a lock that can still cover the request and its signed window, and still leaves room in the lock', () => {
    expect(LOCK_MARGIN_BEFORE_SEND_MS).toBeGreaterThanOrEqual(ORDER_DEADLINE_MS + RECV_WINDOW_MS);
    expect(LOCK_MARGIN_BEFORE_SEND_MS).toBeLessThan(BOT_LOCK_MS);
  });

  it('keeps an order good through the whole series of tries, and no longer than a few minutes of price movement', () => {
    const wholeSeries = OUTAGE_RETRY_DELAYS_MS.reduce((sum, delay) => sum + delay, 0);
    expect(ORDER_VALIDITY_MS).toBeGreaterThan(wholeSeries);
    expect(ORDER_VALIDITY_MS).toBeLessThanOrEqual(15 * 60_000);
  });

  it('has a wait for every try after the first', () => {
    expect(OUTAGE_RETRY_DELAYS_MS).toHaveLength(OUTAGE_TRIES - 1);
  });

  it('gives an order alone on its market the whole series before it is put aside for its owner', () => {
    expect(ORDER_MAX_EXCHANGE_FAILURES).toBeGreaterThanOrEqual(OUTAGE_TRIES);
  });

  it('carries a series on when it fails again within the checks of a down market, so reads that answer cannot reset it', () => {
    expect(OUTAGE_SAME_SERIES_WITHIN_MS).toBeGreaterThan(DOWN_CHECK_EVERY_MS);
    expect(DOWN_SLOW_CHECK_EVERY_MS).toBeGreaterThan(DOWN_CHECK_EVERY_MS);
  });

  it('lets a failure that found an order just before it went stale still count as in time', () => {
    expect(TROUBLE_REPORT_GRACE_MS).toBeGreaterThan(ORDER_DEADLINE_MS + RECV_WINDOW_MS);
    expect(TROUBLE_REPORT_GRACE_MS).toBeLessThan(ORDER_VALIDITY_MS);
  });

  it('keeps a due check to one worker for longer than the check can take', () => {
    // The adapter gives up on its check after 10 s (`binance-availability.ts`).
    expect(PROBE_CLAIM_MS).toBeGreaterThan(10_000);
  });

  it('gives a stuck signal back only well after a fan-out of hundreds of bots could finish', () => {
    expect(SIGNAL_LOCK_MS).toBeGreaterThanOrEqual(60_000);
  });

  it('keeps a sent order open far longer than one "could not ask" round', () => {
    expect(UNCONFIRMED_AFTER_MS).toBeGreaterThan(ORDER_VALIDITY_MS);
  });

  it('puts a signal back for a moment only: long enough not to spin, far shorter than the lock a stuck signal is held for', () => {
    expect(SIGNAL_REQUEUE_DELAY_MS).toBeGreaterThan(0);
    expect(SIGNAL_REQUEUE_DELAY_MS).toBeLessThan(SIGNAL_LOCK_MS / 10);
  });

  it('keeps the loop of the account monitor inside its own budget, and its period far longer than the minute the budget counts', () => {
    // One bot a tick: a loop that ticks faster than the budget allows would be stopped by the budget alone, never by its own pace.
    expect(60_000 / MONITOR_TICK_MS).toBeLessThanOrEqual(MONITOR_CHECKS_PER_MINUTE);
    expect(MONITOR_CHECK_EVERY_MS).toBeGreaterThan(60_000);
  });
});
