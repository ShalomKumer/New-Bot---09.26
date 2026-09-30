import { guideImagePath } from '@app/shared';
import type {
  BotStatus,
  ConnectionPauseReason,
  ConnectionStatus,
  ExchangeId,
  GuideImageContentType,
  GuideStep,
} from '@app/shared';
import type { HttpClient } from './http.js';

/** The catalog view ("אסטרטגיות"): what any signed-in user sees. Only active strategies. */
export interface CatalogBot {
  readonly id: string;
  readonly name: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly imageUrl?: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly supportedExchanges: readonly ExchangeId[];
  readonly status: BotStatus;
  readonly createdAt: string;
}

/** The admin view: every status, plus fields a regular user never sees. */
export interface AdminBot extends CatalogBot {
  readonly key: string;
  readonly createdBy: string;
  readonly stats: {
    readonly totalSignals: number;
    readonly lastSignalAt?: string;
  };
  readonly updatedAt: string;
}

export interface CreateBotInput {
  readonly key: string;
  readonly name: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly imageUrl?: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly supportedExchanges?: readonly ExchangeId[];
}

export interface UpdateBotInput {
  readonly name?: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly imageUrl?: string;
  readonly symbol?: string;
  readonly timeframe?: string;
  readonly supportedExchanges?: readonly ExchangeId[];
}

export interface ExchangeAccount {
  readonly id: string;
  readonly userId: string;
  readonly exchange: ExchangeId;
  readonly label: string;
  readonly subAccountRef: string;
  readonly permissions: {
    readonly canTrade: boolean;
    readonly canWithdraw: boolean;
    readonly verifiedAt?: string;
  };
  readonly isUsable: boolean;
  readonly lastVerifiedAt?: string;
  readonly lastErrorAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateExchangeAccountInput {
  readonly exchange: ExchangeId;
  readonly label: string;
  readonly subAccountRef: string;
  readonly apiKey: string;
  readonly apiSecret: string;
}

/**
 * The strategy behind one of the caller's own bots. It is here because the catalog stops
 * listing a strategy an admin switched off, while its users still need its name and that
 * it is no longer active.
 */
export interface ConnectionBot {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly status: BotStatus;
}

/** A user's bot: one strategy running on one of their exchange sub-accounts. */
export interface Connection {
  readonly id: string;
  readonly userId: string;
  readonly botId: string;
  readonly bot: ConnectionBot | null;
  readonly exchangeAccountId: string;
  readonly status: ConnectionStatus;
  /** Present when the system, not the owner, paused it (the strategy was switched off). */
  readonly pauseReason?: ConnectionPauseReason;
  readonly disabledReason?: string;
  readonly lastTradeAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateConnectionInput {
  readonly botId: string;
  readonly exchangeAccountId: string;
}

/** The connection guide of one exchange. `version` 0 means nobody has written it yet. */
export interface Guide {
  readonly exchange: ExchangeId;
  readonly steps: readonly GuideStep[];
  readonly version: number;
  readonly updatedAt: string | null;
}

export interface UploadedGuideImage {
  readonly id: string;
  readonly contentType: GuideImageContentType;
  readonly size: number;
}

export interface BotsClient {
  // Catalog - any signed-in, verified user.
  listBots(): Promise<readonly CatalogBot[]>;
  getBot(id: string): Promise<CatalogBot>;

  // Admin bot management.
  admin: {
    listBots(): Promise<readonly AdminBot[]>;
    getBot(id: string): Promise<AdminBot>;
    createBot(input: CreateBotInput): Promise<{ bot: AdminBot; webhookSecret: string }>;
    updateBot(id: string, input: UpdateBotInput): Promise<AdminBot>;
    changeBotStatus(id: string, status: BotStatus): Promise<AdminBot>;
    rotateBotSecret(id: string): Promise<{ bot: AdminBot; webhookSecret: string }>;
    deleteBot(id: string): Promise<void>;
    saveGuide(
      exchange: ExchangeId,
      input: { readonly expectedVersion: number; readonly steps: readonly GuideStep[] },
    ): Promise<Guide>;
    uploadGuideImage(exchange: ExchangeId, file: Blob): Promise<UploadedGuideImage>;
  };

  // The sub-account connection guide, read by any signed-in user.
  getGuide(exchange: ExchangeId): Promise<Guide>;
  /** Where an uploaded guide screenshot is served from. */
  guideImageUrl(imageId: string): string;

  // The caller's own exchange accounts.
  listExchangeAccounts(): Promise<readonly ExchangeAccount[]>;
  getExchangeAccount(id: string): Promise<ExchangeAccount>;
  createExchangeAccount(input: CreateExchangeAccountInput): Promise<ExchangeAccount>;
  renameExchangeAccount(id: string, label: string): Promise<ExchangeAccount>;
  deleteExchangeAccount(id: string): Promise<void>;

  // The caller's own connections.
  listConnections(): Promise<readonly Connection[]>;
  getConnection(id: string): Promise<Connection>;
  createConnection(input: CreateConnectionInput): Promise<Connection>;
  changeConnectionStatus(id: string, status: 'active' | 'paused'): Promise<Connection>;
  deleteConnection(id: string): Promise<void>;
}

export interface BotsClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with authClient. */
  readonly http: HttpClient;
}

export const createBotsClient = ({ http }: BotsClientOptions): BotsClient => {
  const { request } = http;

  return {
    listBots: () =>
      request<{ bots: readonly CatalogBot[] }>('/api/bots', { method: 'GET' }).then((p) => p.bots),
    getBot: (id) =>
      request<{ bot: CatalogBot }>(`/api/bots/${id}`, { method: 'GET' }).then((p) => p.bot),

    admin: {
      listBots: () =>
        request<{ bots: readonly AdminBot[] }>('/api/admin/bots', { method: 'GET' }).then(
          (p) => p.bots,
        ),
      getBot: (id) =>
        request<{ bot: AdminBot }>(`/api/admin/bots/${id}`, { method: 'GET' }).then((p) => p.bot),
      createBot: (input) =>
        request<{ bot: AdminBot; webhookSecret: string }>('/api/admin/bots', {
          method: 'POST',
          body: input,
        }),
      updateBot: (id, input) =>
        request<{ bot: AdminBot }>(`/api/admin/bots/${id}`, { method: 'PATCH', body: input }).then(
          (p) => p.bot,
        ),
      changeBotStatus: (id, status) =>
        request<{ bot: AdminBot }>(`/api/admin/bots/${id}/status`, {
          method: 'PATCH',
          body: { status },
        }).then((p) => p.bot),
      rotateBotSecret: (id) =>
        request<{ bot: AdminBot; webhookSecret: string }>(`/api/admin/bots/${id}/rotate-secret`, {
          method: 'POST',
          body: {},
        }),
      deleteBot: (id) => request<void>(`/api/admin/bots/${id}`, { method: 'DELETE' }),
      saveGuide: (exchange, input) =>
        request<{ guide: Guide }>(`/api/admin/guides/${exchange}`, {
          method: 'PUT',
          body: input,
        }).then((p) => p.guide),
      uploadGuideImage: (exchange, file) =>
        request<{ image: UploadedGuideImage }>(`/api/admin/guides/${exchange}/images`, {
          method: 'POST',
          rawBody: { data: file, contentType: file.type },
        }).then((p) => p.image),
    },

    getGuide: (exchange) =>
      request<{ guide: Guide }>(`/api/guides/${exchange}`, { method: 'GET' }).then((p) => p.guide),
    guideImageUrl: (imageId) => `${http.baseUrl}${guideImagePath(imageId)}`,

    listExchangeAccounts: () =>
      request<{ exchangeAccounts: readonly ExchangeAccount[] }>('/api/exchange-accounts', {
        method: 'GET',
      }).then((p) => p.exchangeAccounts),
    getExchangeAccount: (id) =>
      request<{ exchangeAccount: ExchangeAccount }>(`/api/exchange-accounts/${id}`, {
        method: 'GET',
      }).then((p) => p.exchangeAccount),
    createExchangeAccount: (input) =>
      request<{ exchangeAccount: ExchangeAccount }>('/api/exchange-accounts', {
        method: 'POST',
        body: input,
      }).then((p) => p.exchangeAccount),
    renameExchangeAccount: (id, label) =>
      request<{ exchangeAccount: ExchangeAccount }>(`/api/exchange-accounts/${id}`, {
        method: 'PATCH',
        body: { label },
      }).then((p) => p.exchangeAccount),
    deleteExchangeAccount: (id) =>
      request<void>(`/api/exchange-accounts/${id}`, { method: 'DELETE' }),

    listConnections: () =>
      request<{ connections: readonly Connection[] }>('/api/connections', { method: 'GET' }).then(
        (p) => p.connections,
      ),
    getConnection: (id) =>
      request<{ connection: Connection }>(`/api/connections/${id}`, { method: 'GET' }).then(
        (p) => p.connection,
      ),
    createConnection: (input) =>
      request<{ connection: Connection }>('/api/connections', { method: 'POST', body: input }).then(
        (p) => p.connection,
      ),
    changeConnectionStatus: (id, status) =>
      request<{ connection: Connection }>(`/api/connections/${id}/status`, {
        method: 'PATCH',
        body: { status },
      }).then((p) => p.connection),
    deleteConnection: (id) => request<void>(`/api/connections/${id}`, { method: 'DELETE' }),
  };
};
