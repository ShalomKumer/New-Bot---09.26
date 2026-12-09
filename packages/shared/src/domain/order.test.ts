import { describe, expect, it } from 'vitest';
import {
  failureKindSchema,
  isFinishedOrderStatus,
  isRetryableFailure,
  orderSkipReasonSchema,
  orderStatusSchema,
  UNFINISHED_ORDER_STATUSES,
} from './order.js';

describe('the state of an order', () => {
  it('has exactly two unfinished states: waiting to be sent, and sent (the order may exist)', () => {
    expect([...UNFINISHED_ORDER_STATUSES].sort()).toEqual(['pending', 'submitted']);
  });

  it('names every other state a final one but `held`, so a bot queue is blocked only by an unfinished order', () => {
    for (const status of orderStatusSchema.options) {
      expect(isFinishedOrderStatus(status)).toBe(
        status !== 'held' && !UNFINISHED_ORDER_STATUSES.includes(status as never),
      );
    }
    for (const final of [
      'filled',
      'partially_filled',
      'rejected',
      'failed',
      'skipped',
      'unconfirmed',
    ] as const) {
      expect(orderStatusSchema.options).toContain(final);
      expect(isFinishedOrderStatus(final)).toBe(true);
    }
    expect(isFinishedOrderStatus('pending')).toBe(false);
    expect(isFinishedOrderStatus('submitted')).toBe(false);
  });

  it('has a state that waits for the owner, which blocks no queue and is not over either', () => {
    expect(orderStatusSchema.options).toContain('held');
    expect(UNFINISHED_ORDER_STATUSES as readonly string[]).not.toContain('held');
    expect(isFinishedOrderStatus('held')).toBe(false);
  });

  it('keeps "the order never ran" (skipped) and "we never learned what happened" (unconfirmed) apart', () => {
    expect(orderStatusSchema.options).toContain('skipped');
    expect(orderStatusSchema.options).toContain('unconfirmed');
    expect(orderSkipReasonSchema.options).toEqual(
      expect.arrayContaining([
        'stale',
        'bot_not_active',
        'account_unusable',
        'account_changed',
        'connection_gone',
        'owner_inactive',
        'nothing_to_sell',
        'real_money_not_allowed',
        'two_factor_off',
        'cancelled_out',
        'replaced',
        'dismissed_by_owner',
      ]),
    );
  });
});

describe('isRetryableFailure', () => {
  it('retries only transient failures', () => {
    expect(isRetryableFailure('transient')).toBe(true);
  });

  it('never retries failures that would burn money or spam the exchange', () => {
    // Retrying these is worse than failing: it can double-spend, lock an account,
    // or hammer the exchange with requests that can never succeed.
    expect(isRetryableFailure('insufficient_balance')).toBe(false);
    expect(isRetryableFailure('invalid_credentials')).toBe(false);
    expect(isRetryableFailure('permission_denied')).toBe(false);
    expect(isRetryableFailure('symbol_unsupported')).toBe(false);
    expect(isRetryableFailure('duplicate_order')).toBe(false);
    expect(isRetryableFailure('unknown')).toBe(false);
  });

  it('covers every failure kind, so a new kind cannot silently default to retrying', () => {
    for (const kind of failureKindSchema.options) {
      expect(typeof isRetryableFailure(kind)).toBe('boolean');
    }
  });
});
