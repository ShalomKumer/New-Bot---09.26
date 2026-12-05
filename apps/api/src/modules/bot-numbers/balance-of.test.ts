import { describe, expect, it } from 'vitest';
import { balanceOf } from './balance-of.js';

const readAt = new Date('2026-12-05T10:00:00.000Z');

describe('balanceOf', () => {
  it('is null for a bot that was never read - not zero', () => {
    expect(balanceOf(undefined)).toBeNull();
    expect(balanceOf(null)).toBeNull();
    expect(balanceOf({})).toBeNull();
    expect(balanceOf({ balance: null })).toBeNull();
  });

  it('gives the coin, the amount and the time of the request', () => {
    expect(balanceOf({ balance: { asset: 'USDT', free: '12.5', readAt } })).toEqual({
      asset: 'USDT',
      free: '12.5',
      readAt: '2026-12-05T10:00:00.000Z',
      lastReadFailed: false,
    });
  });

  it('keeps "0" as a reading: an empty account is something that was read', () => {
    expect(balanceOf({ balance: { asset: 'USDT', free: '0', readAt } })?.free).toBe('0');
  });

  it('says the last try failed only when it came after the reading', () => {
    const later = new Date('2026-12-05T11:00:00.000Z');
    const earlier = new Date('2026-12-05T09:00:00.000Z');

    expect(
      balanceOf({ balance: { asset: 'USDT', free: '1', readAt }, balanceFailedAt: later })
        ?.lastReadFailed,
    ).toBe(true);
    // A failure that a later reading already answered says nothing now.
    expect(
      balanceOf({ balance: { asset: 'USDT', free: '1', readAt }, balanceFailedAt: earlier })
        ?.lastReadFailed,
    ).toBe(false);
  });

  it('reads what cannot be read as never read, never as a number to show', () => {
    for (const bad of [
      { asset: 'usdt', free: '1', readAt },
      { asset: 'USDT', free: '1e5', readAt },
      { asset: 'USDT', free: '-1', readAt },
      { asset: 'USDT', free: '', readAt },
      { asset: 'USDT', free: '1', readAt: new Date('nonsense') },
      { asset: '', free: '1', readAt },
      { asset: 'USDT', free: null, readAt },
    ]) {
      expect(balanceOf({ balance: bad })).toBeNull();
    }
  });
});
