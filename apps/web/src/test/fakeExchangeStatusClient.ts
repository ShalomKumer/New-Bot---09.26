import { vi } from 'vitest';
import type { ExchangeOutageView, ExchangeStatusClient } from '../api/exchangeStatusClient.js';

/** An exchange that has not answered since the morning, with the bot of the fakes on it and nothing waiting. */
export const sampleOutage = (overrides: Partial<ExchangeOutageView> = {}): ExchangeOutageView => ({
  exchange: 'binance',
  network: 'testnet',
  state: 'down',
  since: '2026-11-26T10:00:00.000Z',
  connectionIds: ['conn-1'],
  orders: [],
  ...overrides,
});

export interface FakeExchangeStatusClient extends ExchangeStatusClient {
  readonly outages: ReturnType<typeof vi.fn<ExchangeStatusClient['outages']>>;
}

/** Starts with every exchange working. */
export const createFakeExchangeStatusClient = (): FakeExchangeStatusClient => ({
  outages: vi.fn<ExchangeStatusClient['outages']>().mockResolvedValue([]),
});
