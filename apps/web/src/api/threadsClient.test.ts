import { describe, expect, it, vi } from 'vitest';
import { ApiError, createHttpClient } from './http.js';
import { createThreadsClient } from './threadsClient.js';
import { sampleThread, sampleThreadsPage } from '../test/fakeThreadsClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client: createThreadsClient({ http }), fetchImpl };
};

const urlOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, call = 0): string =>
  String(fetchImpl.mock.calls[call]?.[0]);

const ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';

describe('threadsClient.listThreads', () => {
  it('asks for the first page with no query at all', async () => {
    const page = sampleThreadsPage();
    const { client, fetchImpl } = setup(json(200, page));
    expect(await client.listThreads({})).toEqual(page);
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/contact/me/threads');
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', credentials: 'include' });
  });

  it('puts the cursor in the query, and leaves out an empty one', async () => {
    const { client, fetchImpl } = setup(
      json(200, sampleThreadsPage()),
      json(200, sampleThreadsPage()),
    );
    await client.listThreads({ cursor: `1_${ID}` });
    await client.listThreads({ cursor: '' });
    expect(urlOf(fetchImpl, 0)).toBe(`https://api.test/api/contact/me/threads?cursor=1_${ID}`);
    expect(urlOf(fetchImpl, 1)).toBe('https://api.test/api/contact/me/threads');
  });

  it('turns a refusal into a typed error', async () => {
    const { client } = setup(
      json(401, { error: { code: 'UNAUTHORIZED', message: 'server text' } }),
    );
    await expect(client.listThreads({})).rejects.toBeInstanceOf(ApiError);
  });
});

describe('threadsClient.thread', () => {
  it('reads one conversation from its own route, and encodes the id', async () => {
    const thread = sampleThread();
    const { client, fetchImpl } = setup(json(200, thread), json(200, thread));
    expect(await client.thread(ID)).toEqual(thread);
    await client.thread('a/b');
    expect(urlOf(fetchImpl, 0)).toBe(`https://api.test/api/contact/me/threads/${ID}`);
    expect(urlOf(fetchImpl, 1)).toBe('https://api.test/api/contact/me/threads/a%2Fb');
  });

  it('says "not found" the same way for a conversation that is another person’s', async () => {
    const { client } = setup(json(404, { error: { code: 'NOT_FOUND', message: 'x' } }));
    await expect(client.thread(ID)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('threadsClient.reply', () => {
  it('posts the text, and only the text, to the conversation’s replies', async () => {
    const answer = {
      message: { by: 'person', text: 'תודה', at: '2026-11-10T10:00:00.000Z' },
      state: 'open',
      reopened: true,
    };
    const { client, fetchImpl } = setup(json(201, answer));
    expect(await client.reply(ID, 'תודה')).toEqual(answer);
    expect(urlOf(fetchImpl)).toBe(`https://api.test/api/contact/me/threads/${ID}/replies`);
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(JSON.parse(String(init?.body))).toEqual({ text: 'תודה' });
  });

  it('keeps the code of the daily limit, apart from the limit per address', async () => {
    const { client } = setup(
      json(429, { error: { code: 'CONTACT_DAILY_LIMIT', message: 'x' } }),
      json(429, { error: { code: 'TOO_MANY_REQUESTS', message: 'x' } }),
    );
    await expect(client.reply(ID, 'a')).rejects.toMatchObject({ code: 'CONTACT_DAILY_LIMIT' });
    await expect(client.reply(ID, 'a')).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });
});

describe('threadsClient.markRead', () => {
  it('says up to which time the person saw the conversation', async () => {
    const { client, fetchImpl } = setup(json(200, { read: true }));
    await expect(client.markRead(ID, '2026-11-10T09:30:00.000Z')).resolves.toBeUndefined();
    expect(urlOf(fetchImpl)).toBe(`https://api.test/api/contact/me/threads/${ID}/read`);
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init).toMatchObject({ method: 'POST' });
    expect(JSON.parse(String(init?.body))).toEqual({ lastAt: '2026-11-10T09:30:00.000Z' });
  });
});

describe('threadsClient.newCount', () => {
  it('gives the bare number', async () => {
    const { client, fetchImpl } = setup(json(200, { count: 3 }));
    expect(await client.newCount()).toBe(3);
    expect(urlOf(fetchImpl)).toBe('https://api.test/api/contact/me/threads/new-count');
  });
});
