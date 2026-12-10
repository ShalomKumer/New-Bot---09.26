import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runSmoke } from './smoke.mjs';

// A fake of the site the deploy files describe, and of the ways it can be wrong. `broken` changes one thing; the smoke test must notice.
const SECURITY = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'",
};

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...SECURITY, ...headers },
  });

/** The site as it should be. `broken` may override any of the answers. */
const site =
  (broken = {}) =>
  async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method ?? 'GET';
    const authorized = new Headers(init.headers).has('authorization');
    const key = `${method} ${url.protocol}//${url.pathname}`;
    if (broken[key] !== undefined) return broken[key]();

    if (url.protocol === 'http:') {
      return new Response(null, { status: 308, headers: { location: `https://${url.host}/` } });
    }
    const isAlert = method === 'POST' && url.pathname === '/api/webhooks/tradingview';
    if (isAlert) return json(400, { error: { code: 'WEBHOOK_REFUSED', message: 'refused' } });
    if (!authorized) {
      return new Response(null, {
        status: 401,
        headers: { 'www-authenticate': 'Basic realm="site"', ...SECURITY },
      });
    }
    if (url.pathname === '/api/auth/me') {
      return json(401, { error: { code: 'UNAUTHORIZED' } }, { 'cache-control': 'no-store' });
    }
    if (url.pathname === '/theme.js') return new Response('x', { status: 200, headers: SECURITY });
    return new Response('<html></html>', {
      status: 200,
      headers: { 'content-type': 'text/html', 'cache-control': 'no-cache', ...SECURITY },
    });
  };

const gate = { user: 'operator', password: 'long-random-password' };
const failures = (checks) => checks.filter((check) => !check.ok).map((check) => check.name);

describe('the smoke test of a running site', () => {
  it('passes for the site the deploy files describe, from outside and with the gate', async () => {
    const checks = await runSmoke({ base: 'https://site.test', fetchImpl: site(), gate });

    assert.deepEqual(failures(checks), []);
    assert.ok(checks.length >= 15);
  });

  it('checks only what a stranger sees without the gate’s password', async () => {
    const checks = await runSmoke({ base: 'https://site.test', fetchImpl: site(), gate: null });

    assert.deepEqual(failures(checks), []);
    assert.ok(checks.every((check) => !check.name.startsWith('the operator')));
  });

  it('fails when http is not sent to https', async () => {
    const checks = await runSmoke({
      base: 'https://site.test',
      fetchImpl: site({ 'GET http:///': () => new Response('ok', { status: 200 }) }),
      gate,
    });

    assert.deepEqual(failures(checks), ['http is sent to https']);
  });

  it('fails when the site is open to anyone', async () => {
    const open = () => new Response('<html></html>', { status: 200, headers: SECURITY });
    const checks = await runSmoke({
      base: 'https://site.test',
      fetchImpl: site({ 'GET https:///': open, 'GET https:///api/auth/me': open }),
      gate,
    });

    assert.ok(failures(checks).includes('the site asks for a password'));
    assert.ok(failures(checks).includes('the API is behind the gate'));
  });

  it('fails when the gate also shuts TradingView out', async () => {
    const checks = await runSmoke({
      base: 'https://site.test',
      fetchImpl: site({
        'POST https:///api/webhooks/tradingview': () => new Response(null, { status: 401 }),
      }),
      gate,
    });

    assert.deepEqual(failures(checks), [
      'TradingView’s alert gets past the gate and is refused by the API for a stranger',
    ]);
  });

  it('fails when a variant of the alert address gets past the gate', async () => {
    const through = () => json(400, { error: { code: 'WEBHOOK_REFUSED' } });
    for (const [key, name] of [
      [
        'POST https:///API/WEBHOOKS/TRADINGVIEW',
        'the alert address in capitals is behind the gate',
      ],
      ['GET https:///api/webhooks/tradingview', 'the alert address by GET is behind the gate'],
      [
        'POST https:///api/webhooks/tradingview/',
        'the alert address with a trailing slash is behind the gate',
      ],
      [
        'POST https:///api/webhooks/tradingview%2F',
        'the alert address with an encoded slash is behind the gate',
      ],
    ]) {
      const checks = await runSmoke({
        base: 'https://site.test',
        fetchImpl: site({ [key]: through }),
        gate: null,
      });
      assert.deepEqual(failures(checks), [name], key);
    }
  });

  it('fails for each security header that is missing or weak', async () => {
    const without = (name) => () => {
      const headers = { ...SECURITY, 'www-authenticate': 'Basic realm="site"' };
      delete headers[name];
      return new Response(null, { status: 401, headers });
    };
    for (const [header, expected] of [
      ['strict-transport-security', 'the gate’s refusal: HSTS for a year or more'],
      ['x-content-type-options', 'the gate’s refusal: nosniff'],
      [
        'content-security-policy',
        'the gate’s refusal: a content security policy without inline script or a wildcard',
      ],
    ]) {
      const checks = await runSmoke({
        base: 'https://site.test',
        fetchImpl: site({ 'GET https:///': without(header) }),
        gate: null,
      });
      assert.deepEqual(failures(checks), [expected], header);
    }

    const weak = () =>
      new Response(null, {
        status: 401,
        headers: {
          ...SECURITY,
          'www-authenticate': 'Basic realm="site"',
          'content-security-policy': "script-src 'self' 'unsafe-inline'",
        },
      });
    const checks = await runSmoke({
      base: 'https://site.test',
      fetchImpl: site({ 'GET https:///': weak }),
      gate: null,
    });
    assert.deepEqual(failures(checks), [
      'the gate’s refusal: a content security policy without inline script or a wildcard',
    ]);

    // Cloudflare's Turnstile host is let in (docs/bot-check.md); any other host in `script-src` is not.
    const withHost = (host) => () =>
      new Response(null, {
        status: 401,
        headers: {
          ...SECURITY,
          'www-authenticate': 'Basic realm="site"',
          'content-security-policy': `default-src 'self'; script-src 'self' ${host}; frame-ancestors 'none'`,
        },
      });
    const run = (host) =>
      runSmoke({
        base: 'https://site.test',
        fetchImpl: site({ 'GET https:///': withHost(host) }),
        gate: null,
      });
    assert.deepEqual(failures(await run('https://challenges.cloudflare.com')), []);
    assert.deepEqual(failures(await run('https://cdn.example.com')), [
      'the gate’s refusal: a content security policy without inline script or a wildcard',
    ]);
  });

  it('fails when the server names itself', async () => {
    const named = () =>
      new Response(null, {
        status: 401,
        headers: { ...SECURITY, 'www-authenticate': 'Basic realm="site"', server: 'Caddy' },
      });
    const checks = await runSmoke({
      base: 'https://site.test',
      fetchImpl: site({ 'GET https:///': named }),
      gate: null,
    });

    assert.deepEqual(failures(checks), ['the gate’s refusal: no server name']);
  });

  it('fails when the API’s answers can be kept by a browser', async () => {
    const cached = () =>
      json(401, { error: { code: 'UNAUTHORIZED' } }, { 'cache-control': 'public, max-age=60' });
    const checks = await runSmoke({
      base: 'https://site.test',
      fetchImpl: site({ 'GET https:///api/auth/me': cached }),
      gate,
    });

    assert.ok(
      failures(checks).includes(
        'the API answers a stranger with a code and nothing else, and nothing is kept of it',
      ),
    );
  });

  it('fails when an answer of the API names the proxy that passed it on', async () => {
    const named = () =>
      json(
        401,
        { error: { code: 'UNAUTHORIZED' } },
        { 'cache-control': 'no-store', via: '1.1 Caddy' },
      );
    const checks = await runSmoke({
      base: 'https://site.test',
      fetchImpl: site({ 'GET https:///api/auth/me': named }),
      gate,
    });

    assert.ok(
      failures(checks).includes(
        'the API answers a stranger with a code and nothing else, and nothing is kept of it',
      ),
    );
  });

  it('does not fall over when the site does not answer at all', async () => {
    const checks = await runSmoke({
      base: 'https://site.test',
      fetchImpl: async () => {
        throw new Error('connection refused');
      },
      gate,
    });

    assert.ok(failures(checks).length > 0);
    assert.ok(checks.every((check) => typeof check.detail === 'string'));
  });
});
