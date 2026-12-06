import { vi } from 'vitest';
import type { StrategySignalRow, StrategySignalsPage, StrategySignalsSummary } from '@app/shared';
import type { StrategySignalsClient } from '../api/strategySignalsClient.js';

let rowNumber = 0;

/** One signal of a strategy: a buy of the pair at a price, a minute before the end of last November. */
export const sampleSignalRow = (overrides: Partial<StrategySignalRow> = {}): StrategySignalRow => {
  rowNumber += 1;
  return {
    id: `signal-${String(rowNumber)}`,
    action: 'buy',
    symbol: 'BTCUSDT',
    price: '45000.5',
    receivedAt: '2026-11-30T21:59:00.000Z',
    ...overrides,
  };
};

/** The counters of a strategy that has sent nothing. */
export const sampleSignalsSummary = (
  overrides: Partial<StrategySignalsSummary> = {},
): StrategySignalsSummary => ({ total: 0, buys: 0, sells: 0, lastAt: null, ...overrides });

/** A first page of a strategy that has sent nothing: no row, no next page, the counters at none. */
export const sampleSignalsPage = (
  overrides: Partial<StrategySignalsPage> = {},
): StrategySignalsPage => ({
  signals: [],
  nextCursor: null,
  summary: sampleSignalsSummary(),
  ...overrides,
});

export interface FakeStrategySignalsClient extends StrategySignalsClient {
  readonly forStrategy: ReturnType<typeof vi.fn<StrategySignalsClient['forStrategy']>>;
  readonly forStrategyAsOperator: ReturnType<
    typeof vi.fn<StrategySignalsClient['forStrategyAsOperator']>
  >;
}

/** Answers like a strategy that has sent nothing; a test names what it wants to see. */
export const createFakeStrategySignalsClient = (): FakeStrategySignalsClient => ({
  forStrategy: vi.fn<StrategySignalsClient['forStrategy']>().mockResolvedValue(sampleSignalsPage()),
  forStrategyAsOperator: vi
    .fn<StrategySignalsClient['forStrategyAsOperator']>()
    .mockResolvedValue(sampleSignalsPage()),
});
