import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from './http.js';
import { createBotTradesClient } from './botTradesClient.js';
import { sampleTradeRow, sampleTradesPage } from '../test/fakeBotTradesClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (response: Response) => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createBotTradesClient({ http }), fetchImpl };
};

describe('the bot trades client', () => {
  it('reads the first page of a bot with a GET and gives the page back as it is', async () => {
    const page = sampleTradesPage({ trades: [sampleTradeRow()] });
    const { client, fetchImpl } = setup(json(200, page));

    expect(await client.forBot('bot-1')).toEqual(page);

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('https://api.test/api/bot-trades/bot-1');
    expect((init as RequestInit).method).toBe('GET');
  });

  it('asks for the page after a cursor, and the cursor is data: it cannot add a parameter', async () => {
    const { client, fetchImpl } = setup(json(200, sampleTradesPage()));

    await client.forBot('bot-1', '1764590340000_abc&limit=500');

    expect(String(fetchImpl.mock.calls[0]![0])).toBe(
      'https://api.test/api/bot-trades/bot-1?cursor=1764590340000_abc%26limit%3D500',
    );
  });

  it('puts the bot id in the path as data: whatever it holds cannot add a segment', async () => {
    const { client, fetchImpl } = setup(json(200, sampleTradesPage()));

    await client.forBot('a/b c');

    expect(String(fetchImpl.mock.calls[0]![0])).toBe('https://api.test/api/bot-trades/a%2Fb%20c');
  });

  it("throws the API error as it is (another person's bot, the documents not accepted)", async () => {
    const missing = setup(json(404, { error: { code: 'NOT_FOUND', message: 'x' } }));
    await expect(missing.client.forBot('bot-2')).rejects.toMatchObject({ status: 404 });

    const closed = setup(json(403, { error: { code: 'LEGAL_CONSENT_REQUIRED', message: 'x' } }));
    await expect(closed.client.forBot('bot-1')).rejects.toMatchObject({
      status: 403,
      code: 'LEGAL_CONSENT_REQUIRED',
    });
  });
});
