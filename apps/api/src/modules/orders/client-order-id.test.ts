import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { clientOrderIdFor } from './client-order-id.js';

/** Binance's rule for an order id: 1 to 36 letters, digits, dashes and underscores. */
const BINANCE_ID_SHAPE = /^[A-Za-z0-9_-]{1,36}$/;

describe('clientOrderIdFor', () => {
  const signalId = new Types.ObjectId().toString();
  const connectionId = new Types.ObjectId().toString();

  it('is the same for the same signal and connection, every time', () => {
    expect(clientOrderIdFor(signalId, connectionId)).toBe(clientOrderIdFor(signalId, connectionId));
  });

  it("fits Binance's 36 characters and its alphabet", () => {
    for (let i = 0; i < 200; i += 1) {
      const id = clientOrderIdFor(new Types.ObjectId().toString(), new Types.ObjectId().toString());
      expect(id).toMatch(BINANCE_ID_SHAPE);
      expect(id).toHaveLength(32);
    }
  });

  it('differs for another signal and for another connection', () => {
    const id = clientOrderIdFor(signalId, connectionId);
    expect(clientOrderIdFor(new Types.ObjectId().toString(), connectionId)).not.toBe(id);
    expect(clientOrderIdFor(signalId, new Types.ObjectId().toString())).not.toBe(id);
  });

  it('is not symmetric: the signal first, the connection second', () => {
    expect(clientOrderIdFor(signalId, connectionId)).not.toBe(
      clientOrderIdFor(connectionId, signalId),
    );
  });

  it('cannot be confused by moving a separator between the two ids, whatever characters they hold', () => {
    expect(clientOrderIdFor('ab', 'c')).not.toBe(clientOrderIdFor('a', 'bc'));
    expect(clientOrderIdFor('a:b', 'c')).not.toBe(clientOrderIdFor('a', 'b:c'));
    expect(clientOrderIdFor('a","b', 'c')).not.toBe(clientOrderIdFor('a', 'b","c'));
  });

  it('has no collision among many pairs', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i += 1) {
      seen.add(clientOrderIdFor(new Types.ObjectId().toString(), connectionId));
    }
    expect(seen.size).toBe(5000);
  });
});
