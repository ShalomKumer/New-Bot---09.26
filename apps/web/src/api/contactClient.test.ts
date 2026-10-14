import { describe, expect, it, vi } from 'vitest';
import { createContactClient } from './contactClient.js';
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
  return { client: createContactClient({ http }), fetchImpl };
};

describe('contactClient.sendAsVisitor', () => {
  it('posts the address, the topic and the text as JSON, to the public route', async () => {
    const { client, fetchImpl } = setup(json(201, { sent: true }));
    await client.sendAsVisitor({
      email: 'a@example.com',
      topic: 'bots',
      message: 'שלום, יש לי שאלה',
    });

    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe('https://api.test/api/contact');
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(JSON.parse(String(init?.body))).toEqual({
      email: 'a@example.com',
      topic: 'bots',
      message: 'שלום, יש לי שאלה',
    });
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' });
  });

  it('does not try to renew a session when it is refused: nobody is signed in', async () => {
    const { client, fetchImpl } = setup(
      json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }),
    );
    await expect(
      client.sendAsVisitor({ email: 'a@example.com', topic: 'bots', message: 'שלום, יש לי שאלה' }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('turns a refusal into a typed error with the API’s code', async () => {
    const { client } = setup(
      json(400, { error: { code: 'CONTACT_LOOKS_LIKE_SECRET', message: 'server text' } }),
    );
    await expect(
      client.sendAsVisitor({ email: 'a@example.com', topic: 'bots', message: 'שלום, יש לי שאלה' }),
    ).rejects.toMatchObject({ status: 400, code: 'CONTACT_LOOKS_LIKE_SECRET' });
  });
});

describe('contactClient.sendAsAccount', () => {
  it('posts the topic and the text to the signed-in route - and no address', async () => {
    const { client, fetchImpl } = setup(json(201, { sent: true }));
    await client.sendAsAccount({ topic: 'account', message: 'שלום, יש לי שאלה' });

    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe('https://api.test/api/contact/me');
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toEqual({
      topic: 'account',
      message: 'שלום, יש לי שאלה',
    });
  });

  it('renews an expired session once and sends again', async () => {
    const { client, fetchImpl } = setup(
      json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }),
      json(200, {}),
      json(201, { sent: true }),
    );
    await client.sendAsAccount({ topic: 'account', message: 'שלום, יש לי שאלה' });
    expect(fetchImpl.mock.calls.map((call) => String(call[0]))).toEqual([
      'https://api.test/api/contact/me',
      'https://api.test/api/auth/refresh',
      'https://api.test/api/contact/me',
    ]);
  });
});
