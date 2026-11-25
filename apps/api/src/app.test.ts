import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createLogger } from './platform/logger.js';
import { createTestEnv } from './test/helpers.js';

const env = createTestEnv();

const app = createApp({ env, logger: createLogger(env), isDatabaseConnected: () => true });

/** An app whose database is down, for testing the readiness probe. */
const appWithoutDatabase = createApp({
  env,
  logger: createLogger(env),
  isDatabaseConnected: () => false,
});

describe('the proxies in front of the API', () => {
  const appFor = (overrides: Record<string, string>) =>
    createApp({
      env: createTestEnv(overrides),
      logger: createLogger(env),
      isDatabaseConnected: () => true,
    });

  /** Express's own reading of the setting: whether the hop that many steps back from the socket is a proxy it trusts. */
  const trusts = (app: ReturnType<typeof appFor>, hop: number): boolean =>
    (app.get('trust proxy fn') as (address: string, hop: number) => boolean)('10.0.0.1', hop);

  it('trusts exactly the number of proxies the environment gives', () => {
    const twoHops = appFor({ TRUST_PROXY_HOPS: '2' });

    expect([trusts(twoHops, 0), trusts(twoHops, 1), trusts(twoHops, 2)]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('trusts no forwarded address when there are no proxies', () => {
    const noProxy = appFor({ TRUST_PROXY_HOPS: '0' });

    expect(trusts(noProxy, 0)).toBe(false);
  });

  it('keeps one hop when nothing says, as before', () => {
    const unset = appFor({});

    expect([trusts(unset, 0), trusts(unset, 1)]).toEqual([true, false]);
  });
});

describe('GET /health', () => {
  it('reports that the service is alive', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(typeof response.body.uptime).toBe('number');
  });

  it('leaks nothing about the runtime', async () => {
    const response = await request(app).get('/health');
    const body = JSON.stringify(response.body);

    expect(body).not.toMatch(/version/i);
    expect(body).not.toMatch(/hostname/i);
    expect(Object.keys(response.body).sort()).toEqual(['status', 'timestamp', 'uptime']);
  });
});

describe('GET /health/ready', () => {
  it('reports ready when the database is connected', async () => {
    const response = await request(app).get('/health/ready');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ready');
    expect(response.body.database).toBe('connected');
  });

  it('reports 503 when the database is unreachable', async () => {
    // A load balancer must stop sending trading requests to a process that
    // cannot persist them, rather than letting each one fail.
    const response = await request(appWithoutDatabase).get('/health/ready');

    expect(response.status).toBe(503);
    expect(response.body.status).toBe('not_ready');
    expect(response.body.database).toBe('disconnected');
  });

  it('stays alive on /health even while not ready', async () => {
    // Liveness must not depend on the database, or a brief DB blip would get
    // the whole process killed and restarted for no reason.
    const response = await request(appWithoutDatabase).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });
});

describe('security headers', () => {
  it('never advertises the framework', async () => {
    const response = await request(app).get('/health');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('sends hardening headers', async () => {
    const response = await request(app).get('/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.headers['referrer-policy']).toBe('no-referrer');
  });

  it('does not send HSTS outside production', async () => {
    const response = await request(app).get('/health');
    expect(response.headers['strict-transport-security']).toBeUndefined();
  });
});

describe('cors', () => {
  it('allows an origin on the allowlist', async () => {
    const response = await request(app).get('/health').set('Origin', 'http://localhost:5173');
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('does not grant access to an unknown origin', async () => {
    const response = await request(app).get('/health').set('Origin', 'https://evil.example.com');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows the site’s own origin even when it was written with a trailing slash in the environment', async () => {
    const written = createApp({
      env: createTestEnv({
        CORS_ORIGINS: 'https://site.example.com/',
        WEB_APP_URL: 'https://site.example.com',
      }),
      logger: createLogger(env),
      isDatabaseConnected: () => true,
    });

    const response = await request(written)
      .get('/health')
      .set('Origin', 'https://site.example.com');

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('https://site.example.com');
  });

  it('refuses an unknown origin with a 403 and a code of its own, never a system error (iron rule S4)', async () => {
    for (const send of [
      () => request(app).get('/health').set('Origin', 'https://evil.example.com'),
      () => request(app).post('/api/auth/login').set('Origin', 'https://evil.example.com').send({}),
      () =>
        request(app)
          .options('/api/auth/login')
          .set('Origin', 'https://evil.example.com')
          .set('Access-Control-Request-Method', 'POST'),
    ]) {
      const response = await send();

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
      expect(JSON.stringify(response.body)).not.toContain('evil.example.com');
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('does not run the route of a request from an unknown origin: nothing is written for a site that is not ours', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Origin', 'https://evil.example.com')
      .send({ email: 'x@example.test' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
  });
});

describe('unknown routes', () => {
  it('answers with a structured 404', async () => {
    const response = await request(app).get('/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('does not expose a stack trace', async () => {
    const response = await request(app).get('/does-not-exist');
    expect(JSON.stringify(response.body)).not.toMatch(/\.ts:|at .*\(/);
  });
});

describe('request body limits', () => {
  it('rejects a body larger than the cap without crashing', async () => {
    const oversized = { padding: 'x'.repeat(200 * 1024) };

    const response = await request(app)
      .post('/health')
      .set('Content-Type', 'application/json')
      .send(oversized);

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('BAD_REQUEST');
  });

  it('rejects malformed JSON as a client error, not a server error', async () => {
    const response = await request(app)
      .post('/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
  });
});
