import { describe, expect, it } from 'vitest';
import { ORDER_DEADLINE_MS } from '../../exchanges/binance/binance-orders.js';
import { RECV_WINDOW_MS } from '../../exchanges/binance/binance-http.js';
import {
  BOT_LOCK_MS,
  LOCK_MARGIN_BEFORE_SEND_MS,
  NOT_FOUND_PROOF_MS,
  ORDER_MAX_ATTEMPTS,
  ORDER_VALIDITY_MS,
  SIGNAL_LOCK_MS,
  SIGNAL_REQUEUE_DELAY_MS,
  TRANSIENT_RETRY_DELAYS_MS,
  UNCONFIRMED_AFTER_MS,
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

  it('keeps an order good through every retry round, and no longer than a few minutes of price movement', () => {
    const wholeSchedule = TRANSIENT_RETRY_DELAYS_MS.reduce((sum, delay) => sum + delay, 0);
    expect(ORDER_VALIDITY_MS).toBeGreaterThan(wholeSchedule);
    expect(ORDER_VALIDITY_MS).toBeLessThanOrEqual(15 * 60_000);
  });

  it('has a delay for every send after the first, and no send past the cap', () => {
    expect(TRANSIENT_RETRY_DELAYS_MS).toHaveLength(ORDER_MAX_ATTEMPTS - 1);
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
});
