import { describe, expect, it, vi } from 'vitest';
import { createAdminAuditClient } from './adminAuditClient.js';
import { createHttpClient } from './http.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createAdminAuditClient({ http }), fetchImpl };
};

const urlOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, index = 0): string => {
  const call = fetchImpl.mock.calls[index];
  if (call === undefined) throw new Error('fetch was not called');
  return String(call[0]);
};

describe('adminAuditClient.listAudit', () => {
  it('asks for the first page with no query at all, as a read', async () => {
    const { client, fetchImpl } = setup(json(200, { entries: [], nextCursor: null }));

    expect(await client.listAudit({})).toEqual({ entries: [], nextCursor: null });
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/audit');
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', credentials: 'include' });
  });

  it('sends only what was filled in, encoded', async () => {
    const { client, fetchImpl } = setup(json(200, { entries: [], nextCursor: null }));

    await client.listAudit({
      action: 'auth.login',
      outcome: 'failure',
      actor: 'a'.repeat(24),
      target: 'b'.repeat(24),
      from: '2026-10-01T00:00:00.000Z',
      to: '2026-10-02T00:00:00.000Z',
      cursor: '1780000000000_' + 'c'.repeat(24),
    });

    const url = new URL(urlOf(fetchImpl));
    expect(url.pathname).toBe('/api/admin/audit');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      action: 'auth.login',
      outcome: 'failure',
      actor: 'a'.repeat(24),
      target: 'b'.repeat(24),
      from: '2026-10-01T00:00:00.000Z',
      to: '2026-10-02T00:00:00.000Z',
      cursor: '1780000000000_' + 'c'.repeat(24),
    });
    // The colons of a moment travel encoded.
    expect(urlOf(fetchImpl)).toContain('from=2026-10-01T00%3A00%3A00.000Z');
  });

  it('leaves an empty value out', async () => {
    const { client, fetchImpl } = setup(json(200, { entries: [], nextCursor: null }));

    await client.listAudit({ action: 'auth.login', actor: '' });

    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/audit?action=auth.login');
  });

  it('raises the API error as it came', async () => {
    const { client } = setup(
      json(403, { error: { code: 'TWO_FACTOR_REQUIRED', message: 'Turn it on' } }),
    );

    await expect(client.listAudit({})).rejects.toMatchObject({
      status: 403,
      code: 'TWO_FACTOR_REQUIRED',
    });
  });
});
