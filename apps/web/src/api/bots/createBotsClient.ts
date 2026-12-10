import { guideImagePath, type ExchangeId } from '@app/shared';
import type { HttpClient } from '../http.js';
import type {
  CatalogBot,
  AdminBot,
  Connection,
  Guide,
  TimeframeList,
  UploadedGuideImage,
} from './types.js';
import type { BotsClient } from './contract.js';

/** What the bots client is built from. */
export interface BotsClientOptions {
  /** Always the app's shared http layer, so refresh-and-retry is coordinated with authClient. */
  readonly http: HttpClient;
}

/** Builds the bots client: each method is one call of the API, and gives back what the page needs. */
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
      getTimeframes: () =>
        request<{ list: TimeframeList }>('/api/admin/timeframes', { method: 'GET' }).then(
          (p) => p.list,
        ),
      saveTimeframes: (timeframes) =>
        request<{ list: TimeframeList }>('/api/admin/timeframes', {
          method: 'PUT',
          body: { timeframes },
        }).then((p) => p.list),
    },

    getGuide: (exchange) =>
      request<{ guide: Guide }>(`/api/guides/${exchange}`, { method: 'GET' }).then((p) => p.guide),
    guideImageUrl: (imageId) => `${http.baseUrl}${guideImagePath(imageId)}`,

    realMoneyExchanges: () =>
      request<{ exchanges: readonly ExchangeId[] }>('/api/real-money', { method: 'GET' }).then(
        (p) => p.exchanges,
      ),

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
    changeConnectionMode: (id, input) =>
      request<{ connection: Connection }>(`/api/connections/${id}/mode`, {
        method: 'PUT',
        body: input,
      }).then((p) => p.connection),
    deleteConnection: (id) => request<void>(`/api/connections/${id}`, { method: 'DELETE' }),
  };
};
