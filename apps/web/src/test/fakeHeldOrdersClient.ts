import { vi } from 'vitest';
import type { HeldOrdersClient, HeldOrderView } from '../api/heldOrdersClient.js';

/** A sell that waits for its owner, for an alert of the morning: the usual starting point of a test of the card. */
export const sampleHeldOrder = (overrides: Partial<HeldOrderView> = {}): HeldOrderView => ({
  id: 'held-1',
  connectionId: 'conn-1',
  side: 'sell',
  symbol: 'BTCUSDT',
  exchange: 'binance',
  network: 'testnet',
  signalReceivedAt: '2026-11-26T10:00:00.000Z',
  heldAt: '2026-11-26T10:10:00.000Z',
  reason: 'exchange_failures',
  ...overrides,
});

export interface FakeHeldOrdersClient extends HeldOrdersClient {
  readonly list: ReturnType<typeof vi.fn<HeldOrdersClient['list']>>;
  readonly resume: ReturnType<typeof vi.fn<HeldOrdersClient['resume']>>;
  readonly dismiss: ReturnType<typeof vi.fn<HeldOrdersClient['dismiss']>>;
}

/** Starts with nothing waiting; the decisions are unprogrammed and a test makes them answer. */
export const createFakeHeldOrdersClient = (): FakeHeldOrdersClient => ({
  list: vi.fn<HeldOrdersClient['list']>().mockResolvedValue([]),
  resume: vi.fn<HeldOrdersClient['resume']>(),
  dismiss: vi.fn<HeldOrdersClient['dismiss']>(),
});
