import { vi } from 'vitest';
import type { BotTradeRow, BotTradesPage } from '@app/shared';
import type { BotTradesClient } from '../api/botTradesClient.js';

let rowNumber = 0;

/** One order of a bot: a buy of ADA for dollars that was filled in full, a minute before the end of last November. */
export const sampleTradeRow = (overrides: Partial<BotTradeRow> = {}): BotTradeRow => {
  rowNumber += 1;
  return {
    id: `trade-${String(rowNumber)}`,
    side: 'buy',
    status: 'filled',
    symbol: 'ADAUSDT',
    signalAt: '2026-11-30T21:59:00.000Z',
    completedAt: '2026-11-30T21:59:02.000Z',
    baseAsset: 'ADA',
    quoteAsset: 'USDT',
    quantity: '100',
    total: '45.5',
    averagePrice: '0.455',
    failureKind: null,
    skipReason: null,
    otherAccountLabel: null,
    otherNetwork: null,
    ...overrides,
  };
};

/** A page of a bot that has made no order: no row and no next page. */
export const sampleTradesPage = (overrides: Partial<BotTradesPage> = {}): BotTradesPage => ({
  trades: [],
  nextCursor: null,
  ...overrides,
});

export interface FakeBotTradesClient extends BotTradesClient {
  readonly forBot: ReturnType<typeof vi.fn<BotTradesClient['forBot']>>;
}

/** Answers like a bot that has made no order; a test names what it wants to see. */
export const createFakeBotTradesClient = (): FakeBotTradesClient => ({
  forBot: vi.fn<BotTradesClient['forBot']>().mockResolvedValue(sampleTradesPage()),
});
