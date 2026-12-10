import { vi } from 'vitest';
import { DEFAULT_TIMEFRAMES, sortTimeframesLongestFirst } from '@app/shared';
import type {
  AdminBot,
  BotsClient,
  CatalogBot,
  Connection,
  ConnectionAccount,
  Guide,
  TimeframeList,
} from '../api/botsClient.js';

export const sampleCatalogBot = (overrides: Partial<CatalogBot> = {}): CatalogBot => ({
  id: 'bot-1',
  name: 'BTC 1D · אסטרטגיה 1',
  symbol: 'BTCUSDT',
  timeframe: '1D',
  supportedExchanges: ['binance'],
  status: 'active',
  createdAt: '2026-09-01T00:00:00.000Z',
  ...overrides,
});

export const sampleAdminBot = (overrides: Partial<AdminBot> = {}): AdminBot => ({
  ...sampleCatalogBot(),
  key: 'btc-1d-strategy-1',
  createdBy: 'admin-1',
  stats: { totalSignals: 0 },
  updatedAt: '2026-09-01T00:00:00.000Z',
  ...overrides,
});

export const sampleConnectionAccount = (
  overrides: Partial<ConnectionAccount> = {},
): ConnectionAccount => ({
  exchange: 'binance',
  label: 'חשבון בוט BTC',
  subAccountRef: 'sub-1',
  isUsable: true,
  network: 'testnet',
  token: '0123456789abcdef0123456789abcdef',
  ...overrides,
});

export const sampleGuide = (overrides: Partial<Guide> = {}): Guide => ({
  exchange: 'binance',
  steps: [],
  version: 0,
  updatedAt: null,
  ...overrides,
});

/** The list the operator's select offers: the default four, unless a test names its own. */
export const sampleTimeframes = (overrides: Partial<TimeframeList> = {}): TimeframeList => ({
  timeframes: [...DEFAULT_TIMEFRAMES],
  updatedAt: null,
  isDefault: true,
  ...overrides,
});

export const sampleConnection = (overrides: Partial<Connection> = {}): Connection => ({
  id: 'conn-1',
  userId: 'user-1',
  botId: 'bot-1',
  bot: {
    id: overrides.botId ?? 'bot-1',
    name: 'BTC 1D · אסטרטגיה 1',
    symbol: 'BTCUSDT',
    timeframe: '1D',
    status: 'active',
    supportedExchanges: ['binance'],
  },
  account: sampleConnectionAccount(),
  status: 'active',
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
  ...overrides,
});

export interface FakeBotsClient extends BotsClient {
  readonly listBots: ReturnType<typeof vi.fn<BotsClient['listBots']>>;
  readonly getBot: ReturnType<typeof vi.fn<BotsClient['getBot']>>;
  readonly admin: {
    readonly listBots: ReturnType<typeof vi.fn<BotsClient['admin']['listBots']>>;
    readonly getBot: ReturnType<typeof vi.fn<BotsClient['admin']['getBot']>>;
    readonly createBot: ReturnType<typeof vi.fn<BotsClient['admin']['createBot']>>;
    readonly updateBot: ReturnType<typeof vi.fn<BotsClient['admin']['updateBot']>>;
    readonly changeBotStatus: ReturnType<typeof vi.fn<BotsClient['admin']['changeBotStatus']>>;
    readonly rotateBotSecret: ReturnType<typeof vi.fn<BotsClient['admin']['rotateBotSecret']>>;
    readonly deleteBot: ReturnType<typeof vi.fn<BotsClient['admin']['deleteBot']>>;
    readonly saveGuide: ReturnType<typeof vi.fn<BotsClient['admin']['saveGuide']>>;
    readonly uploadGuideImage: ReturnType<typeof vi.fn<BotsClient['admin']['uploadGuideImage']>>;
    readonly getTimeframes: ReturnType<typeof vi.fn<BotsClient['admin']['getTimeframes']>>;
    readonly saveTimeframes: ReturnType<typeof vi.fn<BotsClient['admin']['saveTimeframes']>>;
  };
  readonly getGuide: ReturnType<typeof vi.fn<BotsClient['getGuide']>>;
  readonly guideImageUrl: ReturnType<typeof vi.fn<BotsClient['guideImageUrl']>>;
  readonly realMoneyExchanges: ReturnType<typeof vi.fn<BotsClient['realMoneyExchanges']>>;
  readonly listConnections: ReturnType<typeof vi.fn<BotsClient['listConnections']>>;
  readonly getConnection: ReturnType<typeof vi.fn<BotsClient['getConnection']>>;
  readonly createConnection: ReturnType<typeof vi.fn<BotsClient['createConnection']>>;
  readonly replaceConnectionKey: ReturnType<typeof vi.fn<BotsClient['replaceConnectionKey']>>;
  readonly checkConnectionAccount: ReturnType<typeof vi.fn<BotsClient['checkConnectionAccount']>>;
  readonly switchConnectionAccount: ReturnType<typeof vi.fn<BotsClient['switchConnectionAccount']>>;
  readonly changeConnectionStatus: ReturnType<typeof vi.fn<BotsClient['changeConnectionStatus']>>;
  readonly changeConnectionMode: ReturnType<typeof vi.fn<BotsClient['changeConnectionMode']>>;
  readonly deleteConnection: ReturnType<typeof vi.fn<BotsClient['deleteConnection']>>;
}

/** Starts with every list empty and every mutation unprogrammed; tests re-program what they need. */
export const createFakeBotsClient = (): FakeBotsClient => ({
  listBots: vi.fn<BotsClient['listBots']>().mockResolvedValue([]),
  getBot: vi.fn<BotsClient['getBot']>(),

  admin: {
    listBots: vi.fn<BotsClient['admin']['listBots']>().mockResolvedValue([]),
    getBot: vi.fn<BotsClient['admin']['getBot']>(),
    createBot: vi.fn<BotsClient['admin']['createBot']>(),
    updateBot: vi.fn<BotsClient['admin']['updateBot']>(),
    changeBotStatus: vi.fn<BotsClient['admin']['changeBotStatus']>(),
    rotateBotSecret: vi.fn<BotsClient['admin']['rotateBotSecret']>(),
    deleteBot: vi.fn<BotsClient['admin']['deleteBot']>().mockResolvedValue(undefined),
    saveGuide: vi.fn<BotsClient['admin']['saveGuide']>(),
    uploadGuideImage: vi.fn<BotsClient['admin']['uploadGuideImage']>(),
    getTimeframes: vi
      .fn<BotsClient['admin']['getTimeframes']>()
      .mockImplementation(() => Promise.resolve(sampleTimeframes())),
    // Answers as the server does: what was sent, longest first, now a saved list.
    saveTimeframes: vi
      .fn<BotsClient['admin']['saveTimeframes']>()
      .mockImplementation((timeframes) =>
        Promise.resolve(
          sampleTimeframes({
            timeframes: sortTimeframesLongestFirst(timeframes),
            updatedAt: '2026-11-20T10:00:00.000Z',
            isDefault: false,
          }),
        ),
      ),
  },

  getGuide: vi
    .fn<BotsClient['getGuide']>()
    .mockImplementation((exchange) => Promise.resolve(sampleGuide({ exchange }))),
  guideImageUrl: vi
    .fn<BotsClient['guideImageUrl']>()
    .mockImplementation((imageId) => `https://api.test/api/guide-images/${imageId}`),

  realMoneyExchanges: vi.fn<BotsClient['realMoneyExchanges']>().mockResolvedValue([]),
  listConnections: vi.fn<BotsClient['listConnections']>().mockResolvedValue([]),
  getConnection: vi.fn<BotsClient['getConnection']>(),
  createConnection: vi.fn<BotsClient['createConnection']>(),
  replaceConnectionKey: vi.fn<BotsClient['replaceConnectionKey']>(),
  checkConnectionAccount: vi
    .fn<BotsClient['checkConnectionAccount']>()
    .mockResolvedValue(undefined),
  switchConnectionAccount: vi.fn<BotsClient['switchConnectionAccount']>(),
  changeConnectionStatus: vi.fn<BotsClient['changeConnectionStatus']>(),
  changeConnectionMode: vi.fn<BotsClient['changeConnectionMode']>(),
  deleteConnection: vi.fn<BotsClient['deleteConnection']>().mockResolvedValue(undefined),
});
