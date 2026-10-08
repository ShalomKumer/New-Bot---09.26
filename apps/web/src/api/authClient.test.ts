import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError, createAuthClient } from './authClient.js';
import { sampleUser } from '../test/fakeAuthClient.js';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const noContent = (): Response => new Response(null, { status: 204 });

const errorBody = (code: string, message = 'nope', details?: unknown) => ({
  error: { code, message, ...(details !== undefined ? { details } : {}) },
});

const setup = (...responses: Array<Response | Error>) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) {
    if (response instanceof Error) fetchImpl.mockRejectedValueOnce(response);
    else fetchImpl.mockResolvedValueOnce(response);
  }
  const client = createAuthClient({ baseUrl: 'https://api.test', fetchImpl });
  return { client, fetchImpl };
};

const callOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, index: number) => {
  const call = fetchImpl.mock.calls[index];
  if (call === undefined) throw new Error(`fetch was not called ${index + 1} times`);
  const [url, init] = call;
  return { url: String(url), init: init ?? {} };
};

describe('createAuthClient', () => {
  it('posts JSON with credentials and returns the user', async () => {
    const user = sampleUser();
    const { client, fetchImpl } = setup(json(201, { user }));

    const result = await client.register({
      email: 'dana@example.com',
      password: 'correct horse battery',
      displayName: 'דנה',
    });

    expect(result).toEqual(user);
    const { url, init } = callOf(fetchImpl, 0);
    expect(url).toBe('https://api.test/api/auth/register');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({
      email: 'dana@example.com',
      password: 'correct horse battery',
      displayName: 'דנה',
    });
  });

  it('sends GET requests without a body or content type', async () => {
    const { client, fetchImpl } = setup(json(200, { user: sampleUser() }));

    await client.me();

    const { init } = callOf(fetchImpl, 0);
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.headers).not.toHaveProperty('Content-Type');
  });

  it('turns the error envelope into an ApiError with code, status and details', async () => {
    const details = [{ path: 'email', message: 'Invalid email' }];
    const { client } = setup(json(400, errorBody('VALIDATION_ERROR', 'Invalid request', details)));

    const failure = await client.login({ email: 'x', password: 'y' }).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(ApiError);
    const error = failure as ApiError;
    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual(details);
  });

  it('drops malformed validation details instead of trusting them', async () => {
    const details = [{ path: 'email', message: 'ok' }, { path: 42 }, 'garbage', null];
    const { client } = setup(json(400, errorBody('VALIDATION_ERROR', 'Invalid', details)));

    const error = (await client
      .login({ email: 'x', password: 'y' })
      .catch((e: unknown) => e)) as ApiError;

    expect(error.details).toEqual([{ path: 'email', message: 'ok' }]);
  });

  it('derives a code from the status when the body is not our envelope', async () => {
    const cases: Array<[Response, number, string]> = [
      [new Response('<html>Bad gateway</html>', { status: 502 }), 502, 'INTERNAL_ERROR'],
      [json(429, { message: 'slow down' }), 429, 'TOO_MANY_REQUESTS'],
      [json(401, {}), 401, 'UNAUTHORIZED'],
      [json(418, null), 418, 'BAD_REQUEST'],
    ];

    for (const [response, status, code] of cases) {
      const { client } = setup(response);
      const error = (await client
        .login({ email: 'x', password: 'y' })
        .catch((e: unknown) => e)) as ApiError;
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(status);
      expect(error.code).toBe(code);
    }
  });

  it('reports an unreachable API as a NetworkError', async () => {
    const { client } = setup(new TypeError('Failed to fetch'));

    await expect(client.me()).rejects.toBeInstanceOf(NetworkError);
  });

  it('logout resolves on 204 with no body', async () => {
    const { client } = setup(noContent());

    await expect(client.logout()).resolves.toBeUndefined();
  });

  it('resend resolves on 202', async () => {
    const { client, fetchImpl } = setup(json(202, { ok: true }));

    await expect(client.resendVerification()).resolves.toBeUndefined();
    expect(JSON.parse(String(callOf(fetchImpl, 0).init.body))).toEqual({});
  });

  describe('password reset', () => {
    it('asks for a link with just the address, and never refreshes a session for it', async () => {
      const { client, fetchImpl } = setup(json(202, { ok: true }));

      await expect(client.requestPasswordReset('dana@example.com')).resolves.toBeUndefined();

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/auth/password-reset/request');
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({ email: 'dana@example.com' });
    });

    it('sets the password with the token in the body, never in the address', async () => {
      const token = 't'.repeat(43);
      const { client, fetchImpl } = setup(json(200, { ok: true }));

      await expect(client.resetPassword(token, 'a brand new passphrase')).resolves.toBeUndefined();

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/auth/password-reset');
      expect(url).not.toContain(token);
      expect(JSON.parse(String(init.body))).toEqual({ token, password: 'a brand new passphrase' });
    });

    it('does not try to refresh a session when the API says 401', async () => {
      const { client, fetchImpl } = setup(json(401, errorBody('UNAUTHORIZED')));

      const error = (await client
        .resetPassword('t'.repeat(43), 'a brand new passphrase')
        .catch((e: unknown) => e)) as ApiError;

      expect(error).toBeInstanceOf(ApiError);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
  });

  describe('account', () => {
    it('reads the account with the session cookie', async () => {
      const summary = { user: sampleUser(), signIn: { password: true, google: false } };
      const { client, fetchImpl } = setup(json(200, summary));

      await expect(client.account()).resolves.toEqual(summary);

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/account');
      expect(init.method).toBe('GET');
      expect(init.credentials).toBe('include');
    });

    it('renames with PATCH and returns the user', async () => {
      const user = sampleUser({ displayName: 'דנה כהן' });
      const { client, fetchImpl } = setup(json(200, { user }));

      await expect(client.updateDisplayName('דנה כהן')).resolves.toEqual(user);

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/account');
      expect(init.method).toBe('PATCH');
      expect(JSON.parse(String(init.body))).toEqual({ displayName: 'דנה כהן' });
    });

    it('changes the password with both passwords in the body, never in the address', async () => {
      const { client, fetchImpl } = setup(json(200, { ok: true }));

      await expect(
        client.changePassword('correct horse battery staple', 'a brand new passphrase'),
      ).resolves.toBeUndefined();

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/account/password');
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({
        currentPassword: 'correct horse battery staple',
        newPassword: 'a brand new passphrase',
      });
    });

    it('a wrong current password is an error with its code, not a lost session', async () => {
      const { client, fetchImpl } = setup(json(400, errorBody('INCORRECT_PASSWORD')));

      const error = (await client
        .changePassword('wrong', 'a brand new passphrase')
        .catch((e: unknown) => e)) as ApiError;

      expect(error).toBeInstanceOf(ApiError);
      expect(error.code).toBe('INCORRECT_PASSWORD');
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it('signs the other devices out with an empty JSON body', async () => {
      const { client, fetchImpl } = setup(json(200, { ok: true }));

      await expect(client.signOutOthers()).resolves.toBeUndefined();

      const { url, init } = callOf(fetchImpl, 0);
      // Under /api/auth: the refresh cookie is only sent there, and the API needs it.
      expect(url).toBe('https://api.test/api/auth/sign-out-others');
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({});
    });
  });

  describe('expired access token', () => {
    it('refreshes once and retries the original request', async () => {
      const user = sampleUser();
      const { client, fetchImpl } = setup(
        json(401, errorBody('UNAUTHORIZED')),
        json(200, { ok: true }),
        json(200, { user }),
      );

      await expect(client.me()).resolves.toEqual(user);

      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(callOf(fetchImpl, 0).url).toBe('https://api.test/api/auth/me');
      expect(callOf(fetchImpl, 1).url).toBe('https://api.test/api/auth/refresh');
      expect(callOf(fetchImpl, 1).init.method).toBe('POST');
      expect(callOf(fetchImpl, 2).url).toBe('https://api.test/api/auth/me');
    });

    it('gives up with the original 401 when the refresh is refused', async () => {
      const { client, fetchImpl } = setup(
        json(401, errorBody('UNAUTHORIZED')),
        json(401, errorBody('REFRESH_TOKEN_REUSED')),
      );

      const error = (await client.me().catch((e: unknown) => e)) as ApiError;

      expect(error.status).toBe(401);
      expect(error.code).toBe('UNAUTHORIZED');
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('does not retry when the retried request is 401 again', async () => {
      const { client, fetchImpl } = setup(
        json(401, errorBody('UNAUTHORIZED')),
        json(200, { ok: true }),
        json(401, errorBody('UNAUTHORIZED')),
      );

      await expect(client.me()).rejects.toBeInstanceOf(ApiError);
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    });

    it('treats a refresh that fails on the network as refused', async () => {
      const { client, fetchImpl } = setup(
        json(401, errorBody('UNAUTHORIZED')),
        new TypeError('Failed to fetch'),
      );

      const error = (await client.me().catch((e: unknown) => e)) as ApiError;

      expect(error.code).toBe('UNAUTHORIZED');
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('shares one refresh between concurrent requests', async () => {
      const user = sampleUser();
      const attempts = new Map<string, number>();
      const fetchImpl = vi.fn<typeof fetch>((input) => {
        const url = String(input);
        if (url.endsWith('/refresh')) return Promise.resolve(json(200, { ok: true }));
        const attempt = (attempts.get(url) ?? 0) + 1;
        attempts.set(url, attempt);
        return Promise.resolve(
          attempt === 1 ? json(401, errorBody('UNAUTHORIZED')) : json(200, { user }),
        );
      });
      const client = createAuthClient({ baseUrl: 'https://api.test', fetchImpl });

      const [a, b] = await Promise.all([client.me(), client.verifyEmail('t'.repeat(43))]);

      expect(a).toEqual(user);
      expect(b).toEqual(user);
      const refreshCalls = fetchImpl.mock.calls.filter((c) => String(c[0]).endsWith('/refresh'));
      expect(refreshCalls).toHaveLength(1);
    });

    it('never refreshes for login, register or logout', async () => {
      for (const action of [
        (c: ReturnType<typeof createAuthClient>) => c.login({ email: 'x', password: 'y' }),
        (c: ReturnType<typeof createAuthClient>) =>
          c.register({ email: 'x', password: 'y', displayName: 'z' }),
        (c: ReturnType<typeof createAuthClient>) => c.logout(),
      ]) {
        const { client, fetchImpl } = setup(json(401, errorBody('INVALID_CREDENTIALS')));

        await expect(action(client)).rejects.toBeInstanceOf(ApiError);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
      }
    });
  });
});
