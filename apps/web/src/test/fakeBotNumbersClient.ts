import { vi } from 'vitest';
import type {
  BotNumbers,
  BotTradeCounts,
  HomeTotals,
  NetworkTotals,
  PersonNumbers,
} from '@app/shared';
import type { AdminBotNumbersClient } from '../api/adminBotNumbersClient.js';
import type { BotNumbersClient } from '../api/botNumbersClient.js';

/** The counts of a bot that has not traded and has nothing waiting. */
export const sampleCounts = (overrides: Partial<BotTradeCounts> = {}): BotTradeCounts => ({
  confirmedBuys: 0,
  confirmedSells: 0,
  unconfirmed: 0,
  didNotTrade: 0,
  waiting: 0,
  ...overrides,
});

/** The numbers of a bot as they are before anything happened: no balance read, no trade, no result. */
export const sampleBotNumbers = (overrides: Partial<BotNumbers> = {}): BotNumbers => ({
  network: 'testnet',
  balance: null,
  trades: sampleCounts(),
  results: [],
  openPositions: [],
  beyondRecorded: [],
  commissionsLeftOut: [],
  ordersLeftOut: 0,
  ...overrides,
});

/** The totals of one network with one bot on it that was never read. */
export const sampleNetworkTotals = (overrides: Partial<NetworkTotals> = {}): NetworkTotals => ({
  network: 'testnet',
  bots: 1,
  balances: [],
  botsWithoutBalance: 1,
  trades: sampleCounts(),
  results: [],
  beyondRecorded: [],
  commissionsLeftOut: [],
  ordersLeftOut: 0,
  ...overrides,
});

/** A person with no bots: no entry and no network. */
export const samplePersonNumbers = (overrides: Partial<PersonNumbers> = {}): PersonNumbers => ({
  bots: [],
  totals: { networks: [] } satisfies HomeTotals,
  ...overrides,
});

export interface FakeBotNumbersClient extends BotNumbersClient {
  readonly forPerson: ReturnType<typeof vi.fn<BotNumbersClient['forPerson']>>;
  readonly forBot: ReturnType<typeof vi.fn<BotNumbersClient['forBot']>>;
}

/** Answers like a person whose bots have not done anything yet; a test names what it wants to see. */
export const createFakeBotNumbersClient = (): FakeBotNumbersClient => ({
  forPerson: vi.fn<BotNumbersClient['forPerson']>().mockResolvedValue(samplePersonNumbers()),
  forBot: vi.fn<BotNumbersClient['forBot']>().mockResolvedValue(sampleBotNumbers()),
});

export interface FakeAdminBotNumbersClient extends AdminBotNumbersClient {
  readonly ofPerson: ReturnType<typeof vi.fn<AdminBotNumbersClient['ofPerson']>>;
}

/** Answers like a person with no bots. */
export const createFakeAdminBotNumbersClient = (): FakeAdminBotNumbersClient => ({
  ofPerson: vi.fn<AdminBotNumbersClient['ofPerson']>().mockResolvedValue(samplePersonNumbers()),
});
