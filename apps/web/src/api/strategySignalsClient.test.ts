import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from './http.js';
import { createStrategySignalsClient } from './strategySignalsClient.js';
import { sampleSignalRow, sampleSignalsPage } from '../test/fakeStrategySignalsClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (response: Response) => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createStrategySignalsClient({ http }), fetchImpl };
};

describe('the strategy signals client', () => {
  it('reads the first page of a strategy with a GET and gives the page back as it is', async () => {
    const page = sampleSignalsPage({ signals: [sampleSignalRow()] });
    const { client, fetchImpl } = setup(json(200, page));

    expect(await client.forStrategy('strategy-1')).toEqual(page);

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('https://api.test/api/bots/strategy-1/signals');
    expect((init as RequestInit).method).toBe('GET');
  });

  it('asks for the page after a cursor, and the cursor is data: it cannot add a parameter', async () => {
    const { client, fetchImpl } = setup(json(200, sampleSignalsPage({ summary: null })));

    await client.forStrategy('strategy-1', '1764590340000_abc&limit=500');

    expect(String(fetchImpl.mock.calls[0]![0])).toBe(
      'https://api.test/api/bots/strategy-1/signals?cursor=1764590340000_abc%26limit%3D500',
    );
  });

  it('puts the strategy id in the path as data: whatever it holds cannot add a segment', async () => {
    const { client, fetchImpl } = setup(json(200, sampleSignalsPage()));

    await client.forStrategy('a/b c');

    expect(String(fetchImpl.mock.calls[0]![0])).toBe('https://api.test/api/bots/a%2Fb%20c/signals');
  });

  it("asks the operator's route for the operator", async () => {
    const { client, fetchImpl } = setup(json(200, sampleSignalsPage()));

    await client.forStrategyAsOperator('strategy-1', 'c-1');

    expect(String(fetchImpl.mock.calls[0]![0])).toBe(
      'https://api.test/api/admin/bots/strategy-1/signals?cursor=c-1',
    );
  });

  it('throws the API error as it is (a strategy the catalog hides, the documents not accepted)', async () => {
    const hidden = setup(json(404, { error: { code: 'NOT_FOUND', message: 'x' } }));
    await expect(hidden.client.forStrategy('draft-one')).rejects.toMatchObject({ status: 404 });

    const closed = setup(json(403, { error: { code: 'LEGAL_CONSENT_REQUIRED', message: 'x' } }));
    await expect(closed.client.forStrategy('s')).rejects.toMatchObject({
      status: 403,
      code: 'LEGAL_CONSENT_REQUIRED',
    });
  });
});
