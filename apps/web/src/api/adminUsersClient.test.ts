import { describe, expect, it, vi } from 'vitest';
import { createAdminUsersClient } from './adminUsersClient.js';
import { ApiError, createHttpClient } from './http.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createAdminUsersClient({ http }), fetchImpl };
};

const urlOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, index = 0): string => {
  const call = fetchImpl.mock.calls[index];
  if (call === undefined) throw new Error('fetch was not called');
  return String(call[0]);
};

describe('adminUsersClient.listUsers', () => {
  it('asks for the first page with no query at all', async () => {
    const { client, fetchImpl } = setup(json(200, { users: [], nextCursor: null }));

    expect(await client.listUsers({})).toEqual({ users: [], nextCursor: null });
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/users');
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', credentials: 'include' });
  });

  it('sends only what was filled in, encoded', async () => {
    const { client, fetchImpl } = setup(json(200, { users: [], nextCursor: null }));

    await client.listUsers({
      q: 'a+b@x.com',
      status: 'closing',
      legal: 'pending',
      cursor: '507f1f77bcf86cd799439011',
    });

    expect(urlOf(fetchImpl)).toBe(
      'https://api.test/api/admin/users?q=a%2Bb%40x.com&status=closing&legal=pending&cursor=507f1f77bcf86cd799439011',
    );
  });

  it('asks for the people with nothing to accept', async () => {
    const { client, fetchImpl } = setup(json(200, { users: [], nextCursor: null }));

    await client.listUsers({ legal: 'current' });

    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/users?legal=current');
  });

  it('leaves an empty search out', async () => {
    const { client, fetchImpl } = setup(json(200, { users: [], nextCursor: null }));

    await client.listUsers({ q: '', status: 'active' });

    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/users?status=active');
  });

  it('raises the API error as it came', async () => {
    const { client } = setup(
      json(403, { error: { code: 'TWO_FACTOR_REQUIRED', message: 'Turn it on' } }),
    );

    await expect(client.listUsers({})).rejects.toMatchObject({
      status: 403,
      code: 'TWO_FACTOR_REQUIRED',
    });
  });
});

describe('adminUsersClient.getUser', () => {
  it('asks for one person by id', async () => {
    const detail = { user: { id: 'u1' }, consents: [], bots: [], events: [] };
    const { client, fetchImpl } = setup(json(200, detail));

    expect(await client.getUser('507f1f77bcf86cd799439011')).toEqual(detail);
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/users/507f1f77bcf86cd799439011');
  });

  it('never lets an id change the path', async () => {
    const { client, fetchImpl } = setup(json(404, { error: { code: 'NOT_FOUND', message: 'x' } }));

    await expect(client.getUser('../bots?x=1')).rejects.toBeInstanceOf(ApiError);
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/users/..%2Fbots%3Fx%3D1');
  });
});
