import { Types } from 'mongoose';

/**
 * The fields every order carries about its signal and its account (all required: the worker needs them to run the order).
 * For a test that writes an Order straight to the database; a test of the worker makes its orders through the fan-out instead.
 */
export const orderContextFixture = (overrides: Record<string, unknown> = {}) => ({
  strategyId: new Types.ObjectId(),
  signalReceivedAt: new Date('2026-01-01T10:00:00Z'),
  notAfter: new Date('2026-01-01T10:10:00Z'),
  accountExchangeUid: 'fixture-uid',
  accountLabel: 'BTC sub-account',
  ...overrides,
});
