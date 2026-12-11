import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError, createAuthClient, isClaimSent } from './authClient.js';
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

const LEGAL = { terms: '2026-10-10', privacy: '2026-10-10' };

describe('createAuthClient - the address of an unverified account', () => {
  it('tells a registration for such an address from an ordinary one: a link was sent, no user', async () => {
    const { client } = setup(json(202, { claimSent: true }));

    const result = await client.register({
      email: 'dana@example.com',
      password: 'correct horse battery',
      displayName: 'דנה',
      legal: LEGAL,
    });

    expect(result).toEqual({ claimSent: true });
    expect(isClaimSent(result)).toBe(true);
  });

  it('does not take a user for a claim notice', () => {
    expect(isClaimSent(sampleUser())).toBe(false);
  });

  it('redeems the link with the name and password chosen on the page, and returns the user', async () => {
    const user = sampleUser({ emailVerified: true });
    const { client, fetchImpl } = setup(json(201, { user }));

    const result = await client.claimAddress({
      token: 'c'.repeat(43),
      password: 'correct horse battery',
      displayName: 'דנה',
      legal: LEGAL,
    });

    expect(result).toEqual(user);
    const { url, init } = callOf(fetchImpl, 0);
    expect(url).toBe('https://api.test/api/auth/claim-address');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(String(init.body))).toEqual({
      token: 'c'.repeat(43),
      password: 'correct horse battery',
      displayName: 'דנה',
      legal: LEGAL,
    });
  });

  it('never tries to refresh a session for the link (a 401 would only say there is none)', async () => {
    const { client, fetchImpl } = setup(json(401, errorBody('UNAUTHORIZED')));

    await expect(
      client.claimAddress({ token: 'c'.repeat(43), password: 'p', displayName: 'd', legal: LEGAL }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('createAuthClient', () => {
  it('posts JSON with credentials and returns the user', async () => {
    const user = sampleUser();
    const { client, fetchImpl } = setup(json(201, { user }));

    const result = await client.register({
      email: 'dana@example.com',
      password: 'correct horse battery',
      displayName: 'דנה',
      legal: LEGAL,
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
      legal: LEGAL,
    });
  });

  it('sends the versions that were accepted, and returns the user who now has nothing pending', async () => {
    const user = sampleUser({ legalPending: [] });
    const { client, fetchImpl } = setup(json(200, { user }));

    expect(await client.acceptLegal(LEGAL)).toEqual(user);

    const { url, init } = callOf(fetchImpl, 0);
    expect(url).toBe('https://api.test/api/legal/accept');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(String(init.body))).toEqual(LEGAL);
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

    it('saves the choice to hide the amounts with a PATCH, and answers with the person', async () => {
      const user = sampleUser({ hideAmounts: true });
      const { client, fetchImpl } = setup(json(200, { user }));

      await expect(client.setPreferences(true)).resolves.toEqual(user);

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/account/preferences');
      expect(init.method).toBe('PATCH');
      expect(JSON.parse(String(init.body))).toEqual({ hideAmounts: true });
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

  describe('devices', () => {
    it('lists them from under /api/auth, where the refresh cookie goes', async () => {
      const devices = [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          current: true,
          browser: 'Chrome',
          os: 'Windows',
          ip: '203.0.113.7',
          lastActiveAt: '2026-10-12T08:00:00.000Z',
        },
      ];
      const { client, fetchImpl } = setup(json(200, { devices }));

      await expect(client.listDevices()).resolves.toEqual(devices);

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/auth/sessions');
      expect(init.method).toBe('GET');
      expect(init.body).toBeUndefined();
    });

    it('ends one by its id, in a JSON body', async () => {
      const { client, fetchImpl } = setup(json(200, { ok: true }));

      await expect(
        client.endDevice('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
      ).resolves.toBeUndefined();

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/auth/sessions/end');
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
    });

    it('lets the refusal to end the device in use through, with its code', async () => {
      const { client } = setup(
        json(409, { error: { code: 'CURRENT_DEVICE', message: 'Sign out instead' } }),
      );

      await expect(client.endDevice('x')).rejects.toMatchObject({
        status: 409,
        code: 'CURRENT_DEVICE',
      });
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
          c.register({ email: 'x', password: 'y', displayName: 'z', legal: LEGAL }),
        (c: ReturnType<typeof createAuthClient>) => c.logout(),
      ]) {
        const { client, fetchImpl } = setup(json(401, errorBody('INVALID_CREDENTIALS')));

        await expect(action(client)).rejects.toBeInstanceOf(ApiError);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
      }
    });
  });
});

describe('createAuthClient - two-factor', () => {
  it('returns the user for a login, and a marker when a code is still owed', async () => {
    const user = sampleUser({ emailVerified: true });
    const { client } = setup(json(200, { user }), json(200, { twoFactorRequired: true }));

    expect(await client.login({ email: 'dana@example.com', password: 'pw' })).toEqual(user);
    expect(await client.login({ email: 'dana@example.com', password: 'pw' })).toEqual({
      twoFactorRequired: true,
    });
  });

  it('finishes a sign-in with the code, and never retries it as a refresh', async () => {
    const user = sampleUser({ emailVerified: true, twoFactorEnabled: true });
    const { client, fetchImpl } = setup(json(200, { user }));

    expect(await client.verifyTwoFactor('123456')).toEqual(user);

    const { url, init } = callOf(fetchImpl, 0);
    expect(url).toBe('https://api.test/api/auth/2fa');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ code: '123456' });
  });

  it('does not try a refresh when the code is refused as a 401-like failure', async () => {
    const { client, fetchImpl } = setup(json(400, errorBody('SIGN_IN_EXPIRED')));

    await expect(client.verifyTwoFactor('123456')).rejects.toMatchObject({
      code: 'SIGN_IN_EXPIRED',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  describe('adding a password to an account that signs in with Google only', () => {
    it('points the full-page trip through Google at the API', () => {
      const { client } = setup();
      expect(client.googleAddPasswordUrl).toBe('https://api.test/api/auth/google/add-password');
    });

    it('sends the password in the body, never in the address', async () => {
      const { client, fetchImpl } = setup(json(200, { ok: true }));

      await expect(client.addPassword('a brand new passphrase 42')).resolves.toBeUndefined();

      const { url, init } = callOf(fetchImpl, 0);
      expect(url).toBe('https://api.test/api/account/password/add');
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({ newPassword: 'a brand new passphrase 42' });
      expect(url).not.toContain('passphrase');
    });

    it('a missing proof is an error with its code, not a lost session', async () => {
      const { client, fetchImpl } = setup(json(403, errorBody('REAUTH_REQUIRED')));

      const error = (await client
        .addPassword('a brand new passphrase 42')
        .catch((e: unknown) => e)) as ApiError;

      expect(error).toBeInstanceOf(ApiError);
      expect(error.code).toBe('REAUTH_REQUIRED');
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
  });

  it('sends the code with a password change or a reset only when there is one', async () => {
    const { client, fetchImpl } = setup(
      json(200, { ok: true }),
      json(200, { ok: true }),
      json(200, { ok: true }),
      json(200, { ok: true }),
    );

    await client.changePassword('old', 'new');
    await client.changePassword('old', 'new', '123456');
    await client.resetPassword('token', 'new');
    await client.resetPassword('token', 'new', '123456');

    expect(JSON.parse(String(callOf(fetchImpl, 0).init.body))).toEqual({
      currentPassword: 'old',
      newPassword: 'new',
    });
    expect(JSON.parse(String(callOf(fetchImpl, 1).init.body))).toEqual({
      currentPassword: 'old',
      newPassword: 'new',
      twoFactorCode: '123456',
    });
    expect(JSON.parse(String(callOf(fetchImpl, 2).init.body))).toEqual({
      token: 'token',
      password: 'new',
    });
    expect(JSON.parse(String(callOf(fetchImpl, 3).init.body))).toEqual({
      token: 'token',
      password: 'new',
      twoFactorCode: '123456',
    });
  });

  it('sets up, turns on and turns off', async () => {
    const on = sampleUser({ role: 'admin', twoFactorEnabled: true });
    const off = sampleUser({ role: 'admin', twoFactorEnabled: false });
    const { client, fetchImpl } = setup(
      json(200, { secret: 'ABCD', otpauthUrl: 'otpauth://totp/x' }),
      json(200, { user: on, backupCodes: ['abcde-fghjk'] }),
      json(200, { backupCodes: ['mnpqr-stuvw'] }),
      json(200, { user: off }),
    );

    expect(await client.startTwoFactorSetup('pw')).toEqual({
      secret: 'ABCD',
      otpauthUrl: 'otpauth://totp/x',
    });
    expect(await client.enableTwoFactor('123456')).toEqual({
      user: on,
      backupCodes: ['abcde-fghjk'],
    });
    expect(await client.regenerateBackupCodes('pw', 'abcde-fghjk')).toEqual(['mnpqr-stuvw']);
    expect(await client.disableTwoFactor('pw', '654321')).toEqual(off);

    const calls = [0, 1, 2, 3].map((i) => callOf(fetchImpl, i));
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.test/api/account/2fa/setup',
      'https://api.test/api/account/2fa/enable',
      'https://api.test/api/account/2fa/backup-codes',
      'https://api.test/api/account/2fa/disable',
    ]);
    expect(calls.map((c) => JSON.parse(String(c.init.body)))).toEqual([
      { currentPassword: 'pw' },
      { code: '123456' },
      { currentPassword: 'pw', code: 'abcde-fghjk' },
      { currentPassword: 'pw', code: '654321' },
    ]);
  });
});

describe('the data export calls', () => {
  it('asks for the link without a body of its own when there is no code', async () => {
    const { client, fetchImpl } = setup(json(200, { sentTo: 'dana@example.com' }));

    await expect(client.requestDataExport()).resolves.toBe('dana@example.com');

    const { url, init } = callOf(fetchImpl, 0);
    expect(url).toBe('https://api.test/api/account/data-export');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({});
  });

  it('sends the code when there is one', async () => {
    const { client, fetchImpl } = setup(json(200, { sentTo: 'dana@example.com' }));

    await client.requestDataExport('123456');

    expect(JSON.parse(String(callOf(fetchImpl, 0).init.body))).toEqual({ twoFactorCode: '123456' });
  });

  it('hands back the file as text, indented so a person can read it', async () => {
    const { client, fetchImpl } = setup(json(200, { account: { email: 'dana@example.com' } }));

    const text = await client.downloadDataExport('a'.repeat(43));

    expect(text).toBe('{\n  "account": {\n    "email": "dana@example.com"\n  }\n}');
    const { url, init } = callOf(fetchImpl, 0);
    expect(url).toBe('https://api.test/api/account/data-export/download');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(String(init.body))).toEqual({ token: 'a'.repeat(43) });
  });

  it('throws what the server refused with, for the page to explain', async () => {
    const { client } = setup(json(400, errorBody('INVALID_DATA_EXPORT_TOKEN')));

    await expect(client.downloadDataExport('a'.repeat(43))).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_DATA_EXPORT_TOKEN',
    });
  });
});

describe('the account deletion calls', () => {
  it('asks for the link without a body of its own when there is no code', async () => {
    const { client, fetchImpl } = setup(json(200, { sentTo: 'dana@example.com' }));

    await expect(client.requestAccountDeletion()).resolves.toBe('dana@example.com');

    const { url, init } = callOf(fetchImpl, 0);
    expect(url).toBe('https://api.test/api/account/delete');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(String(init.body))).toEqual({});
  });

  it('sends the code when there is one', async () => {
    const { client, fetchImpl } = setup(json(200, { sentTo: 'dana@example.com' }));

    await client.requestAccountDeletion('123456');

    expect(JSON.parse(String(callOf(fetchImpl, 0).init.body))).toEqual({ twoFactorCode: '123456' });
  });

  it('confirms with the token from the link, and resolves with nothing', async () => {
    const { client, fetchImpl } = setup(json(200, { ok: true }));

    await expect(client.confirmAccountDeletion('a'.repeat(43))).resolves.toBeUndefined();

    const { url, init } = callOf(fetchImpl, 0);
    expect(url).toBe('https://api.test/api/account/delete/confirm');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(String(init.body))).toEqual({ token: 'a'.repeat(43) });
  });

  it('throws what the server refused with, for the page to explain', async () => {
    const { client } = setup(json(400, errorBody('INVALID_DELETE_ACCOUNT_TOKEN')));

    await expect(client.confirmAccountDeletion('a'.repeat(43))).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_DELETE_ACCOUNT_TOKEN',
    });
  });
});
