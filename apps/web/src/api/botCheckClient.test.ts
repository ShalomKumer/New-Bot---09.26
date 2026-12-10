import { describe, expect, it, vi } from 'vitest';
import { createBotCheckClient } from './botCheckClient.js';
import { createHttpClient } from './http.js';

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const clientFor = (response: Response) => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createBotCheckClient({ http }), fetchImpl };
};

describe('createBotCheckClient', () => {
  it('asks the API for the public key of the check', async () => {
    const { client, fetchImpl } = clientFor(answer(200, { siteKey: '0x4AAAAAAAexamplesitekey1' }));

    await expect(client.siteKey()).resolves.toBe('0x4AAAAAAAexamplesitekey1');
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(
      'https://api.test/api/bot-check',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('says null when the check is off on the server', async () => {
    const { client } = clientFor(answer(200, { siteKey: null }));

    await expect(client.siteKey()).resolves.toBeNull();
  });

  it.each([[''], [undefined], [42]])('reads %j as no key, never as one to use', async (value) => {
    const { client } = clientFor(answer(200, { siteKey: value }));

    await expect(client.siteKey()).resolves.toBeNull();
  });

  it('does not try to renew a session when the API says 401: the visitor has none', async () => {
    const { client, fetchImpl } = clientFor(answer(401, { error: { code: 'UNAUTHORIZED' } }));

    await expect(client.siteKey()).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
