import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from './http.js';
import { createBotsClient } from './botsClient.js';
import type { AdminBot, CatalogBot, Connection } from './botsClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createBotsClient({ http }), fetchImpl };
};

const callOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, index: number) => {
  const call = fetchImpl.mock.calls[index];
  if (call === undefined) throw new Error(`fetch was not called ${index + 1} times`);
  const [url, init] = call;
  return { url: String(url), method: (init as RequestInit | undefined)?.method };
};

const catalogBot: CatalogBot = {
  id: 'bot-1',
  name: 'BTC 1D',
  symbol: 'BTCUSDT',
  timeframe: '1D',
  supportedExchanges: ['binance'],
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const adminBot: AdminBot = {
  ...catalogBot,
  key: 'btc-1d',
  createdBy: 'user-1',
  stats: { totalSignals: 0 },
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const connection: Connection = {
  id: 'conn-1',
  userId: 'user-1',
  botId: 'bot-1',
  bot: {
    id: 'bot-1',
    name: 'BTC 1D',
    symbol: 'BTCUSDT',
    timeframe: '1D',
    status: 'active',
    supportedExchanges: ['binance'],
  },
  account: {
    exchange: 'binance',
    label: 'BTC sub-account',
    subAccountRef: 'sub-1',
    isUsable: true,
    network: 'testnet',
    token: '0123456789abcdef0123456789abcdef',
  },
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('createBotsClient - catalog', () => {
  it('lists and gets catalog bots', async () => {
    const { client, fetchImpl } = setup(
      json(200, { bots: [catalogBot] }),
      json(200, { bot: catalogBot }),
    );

    await expect(client.listBots()).resolves.toEqual([catalogBot]);
    expect(callOf(fetchImpl, 0)).toEqual({ url: 'https://api.test/api/bots', method: 'GET' });

    await expect(client.getBot('bot-1')).resolves.toEqual(catalogBot);
    expect(callOf(fetchImpl, 1)).toEqual({ url: 'https://api.test/api/bots/bot-1', method: 'GET' });
  });
});

describe('createBotsClient - admin', () => {
  it('creates, lists, gets, updates, changes status, rotates the secret, and deletes a bot', async () => {
    const { client, fetchImpl } = setup(
      json(201, { bot: adminBot, webhookSecret: 's3cr3t' }),
      json(200, { bots: [adminBot] }),
      json(200, { bot: adminBot }),
      json(200, { bot: adminBot }),
      json(200, { bot: { ...adminBot, status: 'active' } }),
      json(200, { bot: adminBot, webhookSecret: 'n3w-s3cr3t' }),
      json(204, undefined),
    );

    await expect(
      client.admin.createBot({ key: 'btc-1d', name: 'BTC 1D', symbol: 'BTCUSDT', timeframe: '1D' }),
    ).resolves.toEqual({ bot: adminBot, webhookSecret: 's3cr3t' });
    expect(callOf(fetchImpl, 0)).toEqual({
      url: 'https://api.test/api/admin/bots',
      method: 'POST',
    });

    await expect(client.admin.listBots()).resolves.toEqual([adminBot]);
    expect(callOf(fetchImpl, 1)).toEqual({ url: 'https://api.test/api/admin/bots', method: 'GET' });

    await expect(client.admin.getBot('bot-1')).resolves.toEqual(adminBot);
    expect(callOf(fetchImpl, 2)).toEqual({
      url: 'https://api.test/api/admin/bots/bot-1',
      method: 'GET',
    });

    await expect(client.admin.updateBot('bot-1', { name: 'BTC 1D v2' })).resolves.toEqual(adminBot);
    expect(callOf(fetchImpl, 3)).toEqual({
      url: 'https://api.test/api/admin/bots/bot-1',
      method: 'PATCH',
    });

    await expect(client.admin.changeBotStatus('bot-1', 'active')).resolves.toEqual({
      ...adminBot,
      status: 'active',
    });
    expect(callOf(fetchImpl, 4)).toEqual({
      url: 'https://api.test/api/admin/bots/bot-1/status',
      method: 'PATCH',
    });

    await expect(client.admin.rotateBotSecret('bot-1')).resolves.toEqual({
      bot: adminBot,
      webhookSecret: 'n3w-s3cr3t',
    });
    expect(callOf(fetchImpl, 5)).toEqual({
      url: 'https://api.test/api/admin/bots/bot-1/rotate-secret',
      method: 'POST',
    });

    await expect(client.admin.deleteBot('bot-1')).resolves.toBeUndefined();
    expect(callOf(fetchImpl, 6)).toEqual({
      url: 'https://api.test/api/admin/bots/bot-1',
      method: 'DELETE',
    });
  });
});

describe('createBotsClient - connections', () => {
  it('starts, lists, gets, renames the account of, changes status of, and deletes a bot', async () => {
    const { client, fetchImpl } = setup(
      json(201, { connection }),
      json(200, { connections: [connection] }),
      json(200, { connection }),
      json(200, { connection: { ...connection, status: 'paused' } }),
      json(204, undefined),
    );

    await expect(
      client.createConnection({
        botId: 'bot-1',
        exchange: 'binance',
        label: 'BTC sub-account',
        subAccountRef: 'sub-1',
        apiKey: 'key',
        apiSecret: 'secret',
        riskAccepted: '2026-10-10',
        mode: 'manual',
      }),
    ).resolves.toEqual(connection);
    // The tick on the risk disclosure and the mode the person chose travel with the key, in the same request.
    expect(JSON.parse(String((fetchImpl.mock.calls[0]?.[1] as RequestInit).body))).toMatchObject({
      riskAccepted: '2026-10-10',
      mode: 'manual',
    });
    expect(callOf(fetchImpl, 0)).toEqual({
      url: 'https://api.test/api/connections',
      method: 'POST',
    });

    await expect(client.listConnections()).resolves.toEqual([connection]);
    expect(callOf(fetchImpl, 1)).toEqual({
      url: 'https://api.test/api/connections',
      method: 'GET',
    });

    await expect(client.getConnection('conn-1')).resolves.toEqual(connection);
    expect(callOf(fetchImpl, 2)).toEqual({
      url: 'https://api.test/api/connections/conn-1',
      method: 'GET',
    });

    await expect(client.changeConnectionStatus('conn-1', 'paused')).resolves.toEqual({
      ...connection,
      status: 'paused',
    });
    expect(callOf(fetchImpl, 3)).toEqual({
      url: 'https://api.test/api/connections/conn-1/status',
      method: 'PATCH',
    });

    await expect(client.deleteConnection('conn-1')).resolves.toBeUndefined();
    expect(callOf(fetchImpl, 4)).toEqual({
      url: 'https://api.test/api/connections/conn-1',
      method: 'DELETE',
    });
  });

  it('replaces the key behind a bot with a PUT that carries only the key and the secret', async () => {
    const { client, fetchImpl } = setup(json(200, { connection }));

    await expect(
      client.replaceConnectionKey('conn-1', { apiKey: 'new-key', apiSecret: 'new-secret' }),
    ).resolves.toEqual(connection);

    expect(callOf(fetchImpl, 0)).toEqual({
      url: 'https://api.test/api/connections/conn-1/account/key',
      method: 'PUT',
    });
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({ apiKey: 'new-key', apiSecret: 'new-secret' });
  });

  it('asks whether a key could be a bot’s new account, with a POST that carries only the key and the exchange', async () => {
    const { client, fetchImpl } = setup(json(200, { verified: true }));

    await expect(
      client.checkConnectionAccount('conn-1', {
        exchange: 'binance',
        apiKey: 'new-key',
        apiSecret: 'new-secret',
      }),
    ).resolves.toBeUndefined();

    expect(callOf(fetchImpl, 0)).toEqual({
      url: 'https://api.test/api/connections/conn-1/account/check',
      method: 'POST',
    });
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({
      exchange: 'binance',
      apiKey: 'new-key',
      apiSecret: 'new-secret',
    });
  });

  it('moves a bot to a new account with a PUT, and returns the bot as it is now', async () => {
    const connection = { id: 'conn-1', account: { label: 'New' } };
    const { client, fetchImpl } = setup(json(200, { connection }));
    const input = {
      exchange: 'binance',
      label: 'New',
      subAccountRef: 'new-sub',
      apiKey: 'new-key',
      apiSecret: 'new-secret',
      expectedAccount: '0123456789abcdef0123456789abcdef',
    } as const;

    await expect(client.switchConnectionAccount('conn-1', input)).resolves.toEqual(connection);

    expect(callOf(fetchImpl, 0)).toEqual({
      url: 'https://api.test/api/connections/conn-1/account',
      method: 'PUT',
    });
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual(input);
  });

  it('reads and saves the connection guide, and uploads a screenshot as a raw image', async () => {
    const guide = { exchange: 'binance', steps: [], version: 0, updatedAt: null };
    const saved = { ...guide, version: 1, updatedAt: '2026-01-01T00:00:00.000Z' };
    const image = { id: 'a'.repeat(24), contentType: 'image/png', size: 3 };
    const { client, fetchImpl } = setup(
      json(200, { guide }),
      json(200, { guide: saved }),
      json(201, { image }),
    );

    await expect(client.getGuide('binance')).resolves.toEqual(guide);
    expect(callOf(fetchImpl, 0)).toEqual({
      url: 'https://api.test/api/guides/binance',
      method: 'GET',
    });

    await expect(
      client.admin.saveGuide('binance', { expectedVersion: 0, steps: [] }),
    ).resolves.toEqual(saved);
    expect(callOf(fetchImpl, 1)).toEqual({
      url: 'https://api.test/api/admin/guides/binance',
      method: 'PUT',
    });
    expect(JSON.parse(String(fetchImpl.mock.calls[1]?.[1]?.body))).toEqual({
      expectedVersion: 0,
      steps: [],
    });

    const file = new File([new Uint8Array([1, 2, 3])], 'shot.png', { type: 'image/png' });
    await expect(client.admin.uploadGuideImage('binance', file)).resolves.toEqual(image);
    expect(callOf(fetchImpl, 2)).toEqual({
      url: 'https://api.test/api/admin/guides/binance/images',
      method: 'POST',
    });
    expect(fetchImpl.mock.calls[2]?.[1]?.body).toBe(file);
    expect(fetchImpl.mock.calls[2]?.[1]?.headers).toMatchObject({ 'Content-Type': 'image/png' });
  });

  it('reads and saves the list of time frames with a GET and a PUT that carries only the list', async () => {
    const list = { timeframes: ['1D', '4h'], updatedAt: null, isDefault: true };
    const saved = {
      timeframes: ['1D', '1h'],
      updatedAt: '2026-01-01T00:00:00.000Z',
      isDefault: false,
    };
    const { client, fetchImpl } = setup(json(200, { list }), json(200, { list: saved }));

    await expect(client.admin.getTimeframes()).resolves.toEqual(list);
    expect(callOf(fetchImpl, 0)).toEqual({
      url: 'https://api.test/api/admin/timeframes',
      method: 'GET',
    });

    await expect(client.admin.saveTimeframes(['1h', '1D'])).resolves.toEqual(saved);
    expect(callOf(fetchImpl, 1)).toEqual({
      url: 'https://api.test/api/admin/timeframes',
      method: 'PUT',
    });
    expect(JSON.parse(String(fetchImpl.mock.calls[1]?.[1]?.body))).toEqual({
      timeframes: ['1h', '1D'],
    });
  });

  it('builds a screenshot address on the API origin from the shared route', () => {
    const { client } = setup();
    expect(client.guideImageUrl('a'.repeat(24))).toBe(
      `https://api.test/api/guide-images/${'a'.repeat(24)}`,
    );
  });
});
