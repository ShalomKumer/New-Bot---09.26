import { describe, expect, it } from 'vitest';
import { createRealMoneyGate } from './real-money-gate.js';

describe('the switch of the real exchange', () => {
  it('is open exactly when the server says so, the same for everyone', () => {
    expect(createRealMoneyGate({ open: true }).isOpen()).toBe(true);
  });

  it('is closed when the server says so - the kill switch', () => {
    expect(createRealMoneyGate({ open: false }).isOpen()).toBe(false);
  });
});
