import { describe, expect, it } from 'vitest';
import { isTerminalSignalStatus, signalActionSchema, signalStatusSchema } from './signal.js';

describe('signalActionSchema', () => {
  it('accepts buy and sell only', () => {
    expect(signalActionSchema.parse('buy')).toBe('buy');
    expect(signalActionSchema.parse('sell')).toBe('sell');
    expect(() => signalActionSchema.parse('short')).toThrow();
    expect(() => signalActionSchema.parse('BUY')).toThrow();
  });
});

describe('isTerminalSignalStatus', () => {
  it('treats completed and failed as final', () => {
    expect(isTerminalSignalStatus('completed')).toBe(true);
    expect(isTerminalSignalStatus('failed')).toBe(true);
  });

  it('treats pending and processing as still in flight', () => {
    // A `processing` signal must stay claimable by the reaper after a crash.
    expect(isTerminalSignalStatus('pending')).toBe(false);
    expect(isTerminalSignalStatus('processing')).toBe(false);
  });

  it('covers every status', () => {
    for (const status of signalStatusSchema.options) {
      expect(typeof isTerminalSignalStatus(status)).toBe('boolean');
    }
  });
});
