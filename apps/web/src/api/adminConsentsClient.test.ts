import { describe, expect, it, vi } from 'vitest';
import { createAdminConsentsClient } from './adminConsentsClient.js';
import { ApiError, createHttpClient } from './http.js';
import { sampleConsentsReport } from '../test/fakeAdminConsentsClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createAdminConsentsClient({ http }), fetchImpl };
};

describe('adminConsentsClient.getReport', () => {
  it('asks for the report as a read, with no query', async () => {
    const report = sampleConsentsReport();
    const { client, fetchImpl } = setup(json(200, report));

    expect(await client.getReport()).toEqual(report);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe('https://api.test/api/admin/consents');
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', credentials: 'include' });
  });

  it('turns a refusal into a typed error', async () => {
    const { client } = setup(
      json(403, { error: { code: 'TWO_FACTOR_REQUIRED', message: 'server text' } }),
    );
    await expect(client.getReport()).rejects.toBeInstanceOf(ApiError);
  });
});
