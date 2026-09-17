import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { parseEnv } from './platform/env.js';
import { createLogger } from './platform/logger.js';

const env = parseEnv({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/trading-test',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
});

const app = createApp({ env, logger: createLogger(env), isDatabaseConnected: () => true });

/** An app whose database is down, for testing the readiness probe. */
const appWithoutDatabase = createApp({
  env,
  logger: createLogger(env),
  isDatabaseConnected: () => false,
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
