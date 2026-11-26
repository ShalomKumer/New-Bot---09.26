import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from './http.js';
import { createExchangeStatusClient } from './exchangeStatusClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (response: Response) => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createExchangeStatusClient({ http }), fetchImpl };
};

describe('the exchange status client', () => {
  it('reads the exchanges that are not working', async () => {
    const outage = {
      exchange: 'binance',
      network: 'testnet',
      state: 'down',
      since: '2026-11-26T10:00:00.000Z',
      connectionIds: ['c1'],
      orders: [],
    };
    const { client, fetchImpl } = setup(json(200, { outages: [outage] }));

    expect(await client.outages()).toEqual([outage]);

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('https://api.test/api/exchange-status');
    expect((init as RequestInit).method).toBe('GET');
  });

  it('throws the API error as it is', async () => {
    const { client } = setup(json(429, { error: { code: 'TOO_MANY_REQUESTS', message: 'x' } }));

    await expect(client.outages()).rejects.toMatchObject({ status: 429 });
  });
});
