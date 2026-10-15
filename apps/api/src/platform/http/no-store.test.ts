import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { createLogger } from '../logger.js';
import { createTestEnv } from '../../test/helpers.js';
import { noStore } from './no-store.js';

const env = createTestEnv();
const app = createApp({ env, logger: createLogger(env), isDatabaseConnected: () => true });

// None of these reaches the database: each is refused before it gets there.
describe('Cache-Control on the API (iron rule S9)', () => {
  it('is no-store on a refusal for want of a session', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('is no-store on a route that does not exist', async () => {
    const res = await request(app).get('/api/nothing-here');

    expect(res.status).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('is no-store on a malformed body and on a body that fails validation', async () => {
    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    const invalid = await request(app).post('/api/auth/login').send({ unexpected: true });

    expect(malformed.status).toBe(400);
    expect(malformed.headers['cache-control']).toBe('no-store');
    expect(invalid.status).toBe(400);
    expect(invalid.headers['cache-control']).toBe('no-store');
  });

  it('is no-store on the sign-out answer and on a preflight', async () => {
    const out = await request(app).post('/api/auth/logout');
    const preflight = await request(app)
      .options('/api/auth/me')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');

    expect(out.status).toBe(204);
    expect(out.headers['cache-control']).toBe('no-store');
    expect(preflight.headers['cache-control']).toBe('no-store');
  });

  it('is no-store on the probes too: there is nothing worth keeping in any answer of this server', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('lets a route that has a reason to differ set its own header after it', async () => {
    const mini = express();
    mini.use(noStore);
    mini.get('/api/public-thing', (_req, res) => {
      res.set('Cache-Control', 'private, max-age=300').send('ok');
    });

    const res = await request(mini).get('/api/public-thing');

    expect(res.headers['cache-control']).toBe('private, max-age=300');
  });
});
