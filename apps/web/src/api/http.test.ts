import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError, createHttpClient } from './http.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('createHttpClient', () => {
  it('parses a successful JSON response', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(json(200, { ok: true }));
    const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });

    await expect(http.request('/api/thing', { method: 'GET' })).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  // Iron rule S9: what the API answers is about whoever is signed in, and must not outlive them in the
  // browser's HTTP cache - not for a sign-out, and not for the refresh that renews the session.
  it('never reads or writes the browser cache, whatever it asks for', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED' } }))
      .mockResolvedValueOnce(json(200, { ok: true }))
      .mockResolvedValueOnce(json(200, { ok: true }))
      .mockResolvedValueOnce(json(200, { ok: true }));
    const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });

    // The first answer is a 401: the refresh and the retry go out with the same rule.
    await http.request('/api/thing', { method: 'GET' });
    await http.request('/api/other', { method: 'POST', body: { a: 1 } });

    expect(fetchImpl).toHaveBeenCalledTimes(4);
    for (const [, init] of fetchImpl.mock.calls) expect(init?.cache).toBe('no-store');
  });

  it('sends the extra headers of one request, and never loses its own', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(200, { ok: true }));
    const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });

    await http.request('/api/form', {
      method: 'POST',
      body: { a: 1 },
      headers: { 'x-bot-check': 'proof-1' },
    });
    await http.request('/api/form', { method: 'POST', body: { a: 1 }, headers: undefined });

    const [first, second] = fetchImpl.mock.calls.map(([, init]) => init?.headers);
    expect(first).toMatchObject({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'x-bot-check': 'proof-1',
    });
    expect(second).not.toHaveProperty('x-bot-check');
  });

  // Two tabs that present the same refresh token at once look like a thief to the API, which ends the whole
  // sign-in: the refresh is made one tab at a time where the browser can say so (Web Locks).
  it('refreshes under a lock shared by the tabs of the browser, and sends the request inside it', async () => {
    const events: string[] = [];
    const request = vi.fn(async (name: string, task: () => Promise<unknown>) => {
      events.push(`lock ${name}`);
      const result = await task();
      events.push('unlock');
      return result;
    });
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    try {
      const fetchImpl = vi.fn<typeof fetch>((input) => {
        events.push(`fetch ${String(input).replace('https://api.test', '')}`);
        const refreshing = String(input).endsWith('/api/auth/refresh');
        const seen = events.filter((event) => event.startsWith('fetch /api/thing')).length;
        return Promise.resolve(
          refreshing || seen > 1 ? json(200, { ok: true }) : json(401, { error: { code: 'X' } }),
        );
      });
      const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });

      await http.request('/api/thing', { method: 'GET' });

      expect(events).toEqual([
        'fetch /api/thing',
        'lock auth-refresh',
        'fetch /api/auth/refresh',
        'unlock',
        'fetch /api/thing',
      ]);
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('refreshes all the same when the browser refuses the lock, and does not send the refresh twice when it is the refresh that fails', async () => {
    const refused = vi.fn(() => Promise.reject(new DOMException('opaque origin', 'SecurityError')));
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: refused } });
    try {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(json(401, { error: { code: 'X' } }))
        .mockResolvedValueOnce(json(200, { ok: true }))
        .mockResolvedValueOnce(json(200, { ok: true }));
      const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });

      await expect(http.request('/api/thing', { method: 'GET' })).resolves.toEqual({ ok: true });

      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(String(fetchImpl.mock.calls[1]?.[0])).toContain('/api/auth/refresh');

      // A lock that is granted, and a refresh that then fails: one attempt, not two.
      const granted = vi.fn((_name: string, task: () => Promise<unknown>) => task());
      Object.defineProperty(navigator, 'locks', {
        configurable: true,
        value: { request: granted },
      });
      const failing = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(json(401, { error: { code: 'X' } }))
        .mockRejectedValueOnce(new TypeError('network'));
      const second = createHttpClient({ baseUrl: 'https://api.test', fetchImpl: failing });

      await expect(second.request('/api/thing', { method: 'GET' })).rejects.toBeInstanceOf(
        ApiError,
      );

      expect(failing).toHaveBeenCalledTimes(2);
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('throws ApiError for a non-ok response and NetworkError when fetch itself fails', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(404, { error: { code: 'NOT_FOUND', message: 'nope' } }));
    const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });

    await expect(http.request('/api/thing', { method: 'GET' })).rejects.toMatchObject(
      new ApiError(404, 'NOT_FOUND', 'nope'),
    );

    const offline = createHttpClient({
      baseUrl: 'https://api.test',
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('offline')),
    });
    await expect(offline.request('/api/thing', { method: 'GET' })).rejects.toBeInstanceOf(
      NetworkError,
    );
  });

  it('shares one refresh across two callers racing an expired access token', async () => {
    // Two "clients" (e.g. authClient and botsClient) built on the same http
    // instance both hit a 401 at once - this is exactly why the refresh state
    // lives here instead of inside each client.
    let refreshCalls = 0;
    const callsByPath: Record<string, number> = {};
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation((input) => {
      const path = String(input).replace('https://api.test', '');
      if (path === '/api/auth/refresh') {
        refreshCalls += 1;
        return Promise.resolve(json(200, { ok: true }));
      }
      callsByPath[path] = (callsByPath[path] ?? 0) + 1;
      const isFirstAttempt = callsByPath[path] === 1;
      return Promise.resolve(isFirstAttempt ? json(401, {}) : json(200, { from: path }));
    });

    const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });

    const [first, second] = await Promise.all([
      http.request('/api/first', { method: 'GET' }),
      http.request('/api/second', { method: 'GET' }),
    ]);

    expect(first).toEqual({ from: '/api/first' });
    expect(second).toEqual({ from: '/api/second' });
    expect(refreshCalls).toBe(1);
  });

  it('does not refresh when refreshOnUnauthorized is false', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(json(401, {}));
    const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });

    await expect(
      http.request('/api/auth/login', { method: 'POST', refreshOnUnauthorized: false }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('sends a file as it is, labelled with its own type, and never as JSON', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(json(201, { ok: true }));
    const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
    const data = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });

    await http.request('/api/upload', {
      method: 'POST',
      rawBody: { data, contentType: 'image/png' },
    });

    const [, init] = fetchImpl.mock.calls[0]!;
    expect(init?.body).toBe(data);
    expect(init?.headers).toMatchObject({ 'Content-Type': 'image/png' });
    expect(init?.credentials).toBe('include');
  });

  it('sends the same file again after a refresh', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(200, {})) // the refresh
      .mockResolvedValueOnce(json(201, { ok: true }));
    const http = createHttpClient({ baseUrl: 'https://api.test', fetchImpl });
    const data = new Blob(['x'], { type: 'image/webp' });

    await http.request('/api/upload', {
      method: 'POST',
      rawBody: { data, contentType: 'image/webp' },
    });

    expect(fetchImpl.mock.calls[2]?.[1]?.body).toBe(data);
  });
});
