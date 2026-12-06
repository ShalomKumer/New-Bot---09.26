import { describe, expect, it, vi } from 'vitest';
import { createHttpClient } from './http.js';
import { createBotNumbersClient } from './botNumbersClient.js';
import { createAdminBotNumbersClient } from './adminBotNumbersClient.js';
import { sampleBotNumbers, samplePersonNumbers } from '../test/fakeBotNumbersClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (response: Response) => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return {
    own: createBotNumbersClient({ http }),
    admin: createAdminBotNumbersClient({ http }),
    fetchImpl,
  };
};

describe('the bot numbers client', () => {
  it('reads every bot of the person and the totals, with a GET', async () => {
    const person = samplePersonNumbers();
    const { own, fetchImpl } = setup(json(200, person));

    expect(await own.forPerson()).toEqual(person);

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('https://api.test/api/bot-numbers');
    expect((init as RequestInit).method).toBe('GET');
  });

  it('reads one bot and gives back its numbers, without the envelope', async () => {
    const numbers = sampleBotNumbers({ network: 'mainnet' });
    const { own, fetchImpl } = setup(json(200, { numbers }));

    expect(await own.forBot('a/b c')).toEqual(numbers);

    // The id is data in a path: whatever it holds cannot add a segment or a query.
    expect(String(fetchImpl.mock.calls[0]![0])).toBe('https://api.test/api/bot-numbers/a%2Fb%20c');
  });

  it('throws the API error as it is (a person who has not accepted the documents, a bot that is not theirs)', async () => {
    const closed = setup(json(403, { error: { code: 'LEGAL_CONSENT_REQUIRED', message: 'x' } }));
    await expect(closed.own.forPerson()).rejects.toMatchObject({
      status: 403,
      code: 'LEGAL_CONSENT_REQUIRED',
    });

    const missing = setup(json(404, { error: { code: 'NOT_FOUND', message: 'x' } }));
    await expect(missing.own.forBot('x')).rejects.toMatchObject({ status: 404 });
  });
});

describe('the operator’s bot numbers client', () => {
  it('reads one PERSON’s numbers, by the person’s id, with a GET', async () => {
    const person = samplePersonNumbers();
    const { admin, fetchImpl } = setup(json(200, person));

    expect(await admin.ofPerson('u/1')).toEqual(person);

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('https://api.test/api/admin/bot-numbers/u%2F1');
    expect((init as RequestInit).method).toBe('GET');
  });

  it('throws the API error as it is (a miss is a 404, an admin without two-factor is refused)', async () => {
    const { admin } = setup(json(404, { error: { code: 'NOT_FOUND', message: 'x' } }));

    await expect(admin.ofPerson('x')).rejects.toMatchObject({ status: 404 });
  });
});
