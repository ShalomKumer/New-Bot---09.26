import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from './http.js';
import { createHeldOrdersClient } from './heldOrdersClient.js';
import type { HeldOrderView } from './heldOrdersClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = (): Response => new Response(null, { status: 204 });

const setup = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createHeldOrdersClient({ http }), fetchImpl };
};

const callOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, index: number) => {
  const call = fetchImpl.mock.calls[index];
  if (call === undefined) throw new Error(`fetch was not called ${String(index + 1)} times`);
  const [url, init] = call;
  const request = init as RequestInit | undefined;
  return { url: String(url), method: request?.method, body: request?.body };
};

const order: HeldOrderView = {
  id: 'o1',
  connectionId: 'c1',
  side: 'sell',
  symbol: 'BTCUSDT',
  exchange: 'binance',
  network: 'testnet',
  signalReceivedAt: '2026-11-26T10:00:00.000Z',
  heldAt: '2026-11-26T10:10:00.000Z',
  reason: 'exchange_failures',
};

describe('the held orders client', () => {
  it("lists the person's own orders that wait for them", async () => {
    const { client, fetchImpl } = setup(json(200, { orders: [order] }));

    expect(await client.list()).toEqual([order]);

    expect(callOf(fetchImpl, 0)).toMatchObject({
      url: 'https://api.test/api/held-orders',
      method: 'GET',
    });
  });

  it('renews and gives up with a POST that carries nothing, to the order named, and reads the empty answer', async () => {
    const { client, fetchImpl } = setup(noContent(), noContent());

    await expect(client.resume('o 1/x')).resolves.toBeUndefined();
    await expect(client.dismiss('o1')).resolves.toBeUndefined();

    expect(callOf(fetchImpl, 0)).toMatchObject({
      url: 'https://api.test/api/held-orders/o%201%2Fx/resume',
      method: 'POST',
      body: '{}',
    });
    expect(callOf(fetchImpl, 1)).toMatchObject({
      url: 'https://api.test/api/held-orders/o1/dismiss',
      method: 'POST',
      body: '{}',
    });
  });

  it('throws the API error as it is, for the page to choose its words from the code', async () => {
    const { client } = setup(json(409, { error: { code: 'HELD_ORDER_SUPERSEDED', message: 'x' } }));

    await expect(client.resume('o1')).rejects.toMatchObject({
      status: 409,
      code: 'HELD_ORDER_SUPERSEDED',
    });
  });
});
