import { describe, expect, it, vi } from 'vitest';
import { createAdminMessagesClient } from './adminMessagesClient.js';
import { ApiError, createHttpClient } from './http.js';
import { sampleAdminThread, sampleMessagesPage } from '../test/fakeAdminMessagesClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createAdminMessagesClient({ http }), fetchImpl };
};

const urlOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, call = 0): string =>
  String(fetchImpl.mock.calls[call]?.[0]);

describe('adminMessagesClient.listMessages', () => {
  it('asks for the open ones with no query at all', async () => {
    const page = sampleMessagesPage();
    const { client, fetchImpl } = setup(json(200, page));
    expect(await client.listMessages({})).toEqual(page);
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/messages');
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', credentials: 'include' });
  });

  it('puts the state and the cursor in the query, and leaves out an empty cursor', async () => {
    const { client, fetchImpl } = setup(
      json(200, sampleMessagesPage()),
      json(200, sampleMessagesPage()),
    );
    await client.listMessages({ state: 'handled', cursor: '1_aaaaaaaaaaaaaaaaaaaaaaaa' });
    await client.listMessages({ state: 'open', cursor: '' });
    expect(urlOf(fetchImpl, 0)).toBe(
      'https://api.test/api/admin/messages?state=handled&cursor=1_aaaaaaaaaaaaaaaaaaaaaaaa',
    );
    expect(urlOf(fetchImpl, 1)).toBe('https://api.test/api/admin/messages?state=open');
  });

  it('turns a refusal into a typed error', async () => {
    const { client } = setup(
      json(403, { error: { code: 'TWO_FACTOR_REQUIRED', message: 'server text' } }),
    );
    await expect(client.listMessages({})).rejects.toBeInstanceOf(ApiError);
  });
});

describe('adminMessagesClient.markHandled', () => {
  it('posts an empty JSON body to the message’s own route', async () => {
    const { client, fetchImpl } = setup(
      json(200, {
        id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        state: 'handled',
        handledAt: '2026-10-14T12:00:00.000Z',
      }),
    );
    const result = await client.markHandled('aaaaaaaaaaaaaaaaaaaaaaaa');
    expect(result.state).toBe('handled');
    expect(urlOf(fetchImpl)).toBe(
      'https://api.test/api/admin/messages/aaaaaaaaaaaaaaaaaaaaaaaa/handled',
    );
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(init?.body).toBe('{}');
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' });
  });

  it('never lets an id change the path', async () => {
    const { client, fetchImpl } = setup(json(404, { error: { code: 'NOT_FOUND', message: 'x' } }));
    await expect(client.markHandled('../users')).rejects.toBeInstanceOf(ApiError);
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/messages/..%2Fusers/handled');
  });
});

describe('adminMessagesClient.thread', () => {
  it('reads one message with its conversation from its own route, and encodes the id', async () => {
    const thread = sampleAdminThread();
    const { client, fetchImpl } = setup(json(200, thread), json(200, thread));
    expect(await client.thread('aaaaaaaaaaaaaaaaaaaaaaaa')).toEqual(thread);
    await client.thread('../users');
    expect(urlOf(fetchImpl, 0)).toBe(
      'https://api.test/api/admin/messages/aaaaaaaaaaaaaaaaaaaaaaaa',
    );
    expect(urlOf(fetchImpl, 1)).toBe('https://api.test/api/admin/messages/..%2Fusers');
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', credentials: 'include' });
  });
});

describe('adminMessagesClient.reply', () => {
  it('posts the text, and only the text, to the message’s replies', async () => {
    const answer = {
      message: { by: 'support', text: 'נשלח לך קישור חדש', at: '2026-10-14T12:00:00.000Z' },
      state: 'open',
    };
    const { client, fetchImpl } = setup(json(201, answer));
    expect(await client.reply('aaaaaaaaaaaaaaaaaaaaaaaa', 'נשלח לך קישור חדש')).toEqual(answer);
    expect(urlOf(fetchImpl)).toBe(
      'https://api.test/api/admin/messages/aaaaaaaaaaaaaaaaaaaaaaaa/replies',
    );
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(JSON.parse(String(init?.body))).toEqual({ text: 'נשלח לך קישור חדש' });
  });

  it('keeps the code of a reply that could not be recorded, apart from the other 503', async () => {
    const { client } = setup(
      json(503, { error: { code: 'REPLY_NOT_RECORDED', message: 'x' } }),
      json(503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } }),
    );
    await expect(client.reply('a', 'x')).rejects.toMatchObject({ code: 'REPLY_NOT_RECORDED' });
    await expect(client.reply('a', 'x')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});

describe('adminMessagesClient.waitingCount', () => {
  it('gives the bare number', async () => {
    const { client, fetchImpl } = setup(json(200, { count: 2 }));
    expect(await client.waitingCount()).toBe(2);
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/admin/messages/waiting');
  });
});
