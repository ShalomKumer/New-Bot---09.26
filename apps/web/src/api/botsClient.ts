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
  /** Which exchanges the strategy runs on - known here even when the catalog no longer lists it. */
  readonly supportedExchanges: readonly ExchangeId[];
}

/**
 * The exchange sub-account a bot runs on. It lives inside the bot: there is no account without one,
 * and deleting the bot deletes it. The keys and the exchange's own id for it are never sent here.
 */
export interface ConnectionAccount {
  readonly exchange: ExchangeId;
  readonly label: string;
  readonly subAccountRef: string;
  readonly isUsable: boolean;
  /**
   * An opaque tag of which sub-account this is. It changes when the bot is moved, not when a key is
   * replaced or the account renamed, and is handed back with a move to say which account was shown.
   */
  readonly token: string;
}

/** A user's bot: one strategy running on one of their exchange sub-accounts. */
export interface Connection {
  readonly id: string;
  readonly userId: string;
  readonly botId: string;
  readonly bot: ConnectionBot | null;
  readonly account: ConnectionAccount;
  readonly status: ConnectionStatus;
  /** Present when the system, not the owner, paused it (the strategy was switched off). */
  readonly pauseReason?: ConnectionPauseReason;
  readonly disabledReason?: string;
  readonly lastTradeAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Starting a bot: the strategy, and the sub-account it runs on with its key. One request. */
export interface CreateConnectionInput {
  readonly botId: string;
  readonly exchange: ExchangeId;
  readonly label: string;
  readonly subAccountRef: string;
  readonly apiKey: string;
  readonly apiSecret: string;
  /** The version of the risk disclosure that was on screen when the box for this bot was ticked. */
  readonly riskAccepted: string;
}

/**
 * A new key for the sub-account a bot already runs on. Nothing else travels with it: the exchange
 * is the bot's own, and which sub-account the key belongs to is read from the exchange.
 */
export interface ReplaceConnectionKeyInput {
  readonly apiKey: string;
  readonly apiSecret: string;
}

/**
 * Asking whether a key could become a bot's new account. The exchange it is for travels with it
 * (it may be another exchange than the bot's own); nothing is saved by asking.
 */
export interface CheckConnectionAccountInput {
  readonly exchange: ExchangeId;
  readonly apiKey: string;
  readonly apiSecret: string;
}

/** Moving a bot to another sub-account, on this exchange or another: the whole new account, key included. */
export interface SwitchConnectionAccountInput extends CheckConnectionAccountInput {
  readonly label: string;
  readonly subAccountRef: string;
  /** The `token` of the account the user was shown: the move is refused if the bot is elsewhere by now. */
  readonly expectedAccount: string;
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

  // The caller's own bots. Each carries its exchange sub-account.
  listConnections(): Promise<readonly Connection[]>;
  getConnection(id: string): Promise<Connection>;
  createConnection(input: CreateConnectionInput): Promise<Connection>;
  renameConnectionAccount(id: string, label: string): Promise<Connection>;
  replaceConnectionKey(id: string, input: ReplaceConnectionKeyInput): Promise<Connection>;
  /** Asks the exchange about a key for a new account. Saves nothing; rejects if it cannot be used. */
  checkConnectionAccount(id: string, input: CheckConnectionAccountInput): Promise<void>;
  /** Moves the bot to the new account in one request, the old account's keys gone with it. */
  switchConnectionAccount(id: string, input: SwitchConnectionAccountInput): Promise<Connection>;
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
    renameConnectionAccount: (id, label) =>
      request<{ connection: Connection }>(`/api/connections/${id}/account`, {
        method: 'PATCH',
        body: { label },
      }).then((p) => p.connection),
    replaceConnectionKey: (id, input) =>
      request<{ connection: Connection }>(`/api/connections/${id}/account/key`, {
        method: 'PUT',
        body: input,
      }).then((p) => p.connection),
    checkConnectionAccount: (id, input) =>
      request<{ verified: boolean }>(`/api/connections/${id}/account/check`, {
        method: 'POST',
        body: input,
      }).then(() => undefined),
    switchConnectionAccount: (id, input) =>
      request<{ connection: Connection }>(`/api/connections/${id}/account`, {
        method: 'PUT',
        body: input,
      }).then((p) => p.connection),
    changeConnectionStatus: (id, status) =>
      request<{ connection: Connection }>(`/api/connections/${id}/status`, {
        method: 'PATCH',
        body: { status },
      }).then((p) => p.connection),
    deleteConnection: (id) => request<void>(`/api/connections/${id}`, { method: 'DELETE' }),
  };
};
