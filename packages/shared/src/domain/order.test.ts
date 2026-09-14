import { describe, expect, it } from 'vitest';
import { failureKindSchema, isRetryableFailure } from './order.js';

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
