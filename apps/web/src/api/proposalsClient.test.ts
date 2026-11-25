import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from './http.js';
import { createProposalsClient } from './proposalsClient.js';
import type { LastProposalView, ProposalView } from './proposalsClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createProposalsClient({ http }), fetchImpl };
};

const callOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, index: number) => {
  const call = fetchImpl.mock.calls[index];
  if (call === undefined) throw new Error(`fetch was not called ${String(index + 1)} times`);
  const [url, init] = call;
  const request = init as RequestInit | undefined;
  return { url: String(url), method: request?.method, body: request?.body };
};

const proposal: ProposalView = {
  id: 'p1',
  connectionId: 'c1',
  side: 'buy',
  symbol: 'BTCUSDT',
  exchange: 'binance',
  price: '45000.5',
  state: 'waiting',
  phase: 'fresh',
  signalReceivedAt: '2026-11-24T10:00:00.000Z',
  warnAt: '2026-11-24T10:30:00.000Z',
  expiresAt: '2026-11-25T10:00:00.000Z',
  decidedAt: null,
};

describe('the proposals client', () => {
  it('lists the waiting proposals of the person, of every bot or of one', async () => {
    const { client, fetchImpl } = setup(
      json(200, { proposals: [proposal] }),
      json(200, { proposals: [] }),
    );

    expect(await client.listWaiting()).toEqual([proposal]);
    expect(await client.listWaiting('c 1/x')).toEqual([]);

    expect(callOf(fetchImpl, 0)).toMatchObject({
      url: 'https://api.test/api/proposals',
      method: 'GET',
    });
    expect(callOf(fetchImpl, 1).url).toBe('https://api.test/api/proposals?connectionId=c%201%2Fx');
  });

  it('asks for the last decision of one bot, and gives null when there is none', async () => {
    const last: LastProposalView = {
      ...proposal,
      state: 'approved',
      phase: null,
      decidedAt: '2026-11-24T10:05:00.000Z',
      order: { status: 'pending', skipReason: null, failureKind: null },
    };
    const { client, fetchImpl } = setup(
      json(200, { proposal: last }),
      json(200, { proposal: null }),
    );

    expect(await client.last('c1')).toEqual(last);
    expect(await client.last('c1')).toBeNull();

    expect(callOf(fetchImpl, 0)).toMatchObject({
      url: 'https://api.test/api/proposals/last?connectionId=c1',
      method: 'GET',
    });
  });

  it('approves and skips with a POST that carries nothing, to the proposal named', async () => {
    const decided = { ...proposal, state: 'approved' } as const;
    const { client, fetchImpl } = setup(
      json(200, { proposal: decided }),
      json(200, { proposal: { ...proposal, state: 'skipped' } }),
    );

    expect((await client.approve('p 1')).state).toBe('approved');
    expect((await client.skip('p1')).state).toBe('skipped');

    expect(callOf(fetchImpl, 0)).toMatchObject({
      url: 'https://api.test/api/proposals/p%201/approve',
      method: 'POST',
      body: '{}',
    });
    expect(callOf(fetchImpl, 1)).toMatchObject({
      url: 'https://api.test/api/proposals/p1/skip',
      method: 'POST',
      body: '{}',
    });
  });

  it('throws the API error as it is, for the page to choose its words from the code', async () => {
    const { client } = setup(json(409, { error: { code: 'PROPOSAL_NOT_WAITING', message: 'x' } }));

    await expect(client.approve('p1')).rejects.toMatchObject({
      status: 409,
      code: 'PROPOSAL_NOT_WAITING',
    });
  });
});
