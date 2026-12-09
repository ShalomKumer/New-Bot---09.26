import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { BOT_CHECK_HEADER, BOT_CHECK_TOKEN_MAX_LENGTH } from '@app/shared';
import { createTestEnv, createTestLogger } from '../../../test/helpers.js';
import { createErrorHandler } from '../../http/error-handler.js';
import {
  createBotCheck,
  createBotCheckFromVerifier,
  disabledBotCheck,
  type BotCheck,
} from './bot-check.js';
import type { BotCheckVerifier, VerifyResult } from './turnstile-verifier.js';

const logger = createTestLogger(createTestEnv());

/** A tiny server with one route behind the gate, and the site's own error handler after it. */
const serverWith = (botCheck: BotCheck) => {
  const app = express();
  app.post('/form', botCheck.gate('contact'), (_req, res) => {
    res.json({ done: true });
  });
  app.use(createErrorHandler(logger));
  return app;
};

const verifierSaying = (result: VerifyResult) => {
  const verify = vi.fn<BotCheckVerifier['verify']>(async () => result);
  return {
    verify,
    check: createBotCheckFromVerifier({ siteKey: 'site-key', verifier: { verify }, logger }),
  };
};

describe('the gate', () => {
  it('lets a good proof through, and asks for it under the form’s own action', async () => {
    const { verify, check } = verifierSaying({ outcome: 'passed', codes: [] });
    const res = await request(serverWith(check)).post('/form').set(BOT_CHECK_HEADER, 'proof-abc');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ done: true });
    expect(verify).toHaveBeenCalledWith({ token: 'proof-abc', action: 'contact' });
  });

  it('refuses a request with no proof, an empty one, or one longer than Turnstile ever makes, without asking Cloudflare', async () => {
    const { verify, check } = verifierSaying({ outcome: 'passed', codes: [] });
    const app = serverWith(check);

    const none = await request(app).post('/form');
    const empty = await request(app).post('/form').set(BOT_CHECK_HEADER, '');
    const long = await request(app)
      .post('/form')
      .set(BOT_CHECK_HEADER, 'x'.repeat(BOT_CHECK_TOKEN_MAX_LENGTH + 1));

    for (const res of [none, empty, long]) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('BOT_CHECK_FAILED');
    }
    expect(verify).not.toHaveBeenCalled();
  });

  it('accepts a proof of exactly the longest length', async () => {
    const { verify, check } = verifierSaying({ outcome: 'passed', codes: [] });
    const res = await request(serverWith(check))
      .post('/form')
      .set(BOT_CHECK_HEADER, 'x'.repeat(BOT_CHECK_TOKEN_MAX_LENGTH));
    expect(res.status).toBe(200);
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('answers 403 BOT_CHECK_FAILED for a refused proof', async () => {
    const { check } = verifierSaying({ outcome: 'refused', codes: ['invalid-input-response'] });
    const res = await request(serverWith(check)).post('/form').set(BOT_CHECK_HEADER, 'proof');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('BOT_CHECK_FAILED');
  });

  it('tells the operator, and not the visitor, when a good proof was made for another host name or form', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const mismatch = verifierSaying({ outcome: 'refused', codes: ['hostname-mismatch'] });
    const bad = verifierSaying({ outcome: 'refused', codes: ['invalid-input-response'] });

    const a = await request(serverWith(mismatch.check)).post('/form').set(BOT_CHECK_HEADER, 'p');
    const b = await request(serverWith(bad.check)).post('/form').set(BOT_CHECK_HEADER, 'p');

    expect(a.status).toBe(403);
    expect(a.body).toEqual(b.body);
    const lines = warn.mock.calls.filter((call) => String(call[1]).includes('another host name'));
    expect(lines).toHaveLength(1);
    expect(JSON.stringify(lines)).not.toContain('"p"');
    warn.mockRestore();
  });

  it('answers 503 BOT_CHECK_UNAVAILABLE when Cloudflare cannot be asked', async () => {
    const { check } = verifierSaying({ outcome: 'unavailable', codes: [] });
    const res = await request(serverWith(check)).post('/form').set(BOT_CHECK_HEADER, 'proof');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('BOT_CHECK_UNAVAILABLE');
  });

  it('answers a wrong secret key exactly as it answers an outage - the visitor is never told that they failed, nor told of the key', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const error = vi.spyOn(logger, 'error');
    const outage = verifierSaying({ outcome: 'unavailable', codes: [] });
    const wrongKey = verifierSaying({ outcome: 'misconfigured', codes: ['invalid-input-secret'] });

    const a = await request(serverWith(outage.check)).post('/form').set(BOT_CHECK_HEADER, 'p');
    const b = await request(serverWith(wrongKey.check)).post('/form').set(BOT_CHECK_HEADER, 'p');

    expect(b.status).toBe(a.status);
    expect(b.body).toEqual(a.body);
    expect(JSON.stringify(b.body).toLowerCase()).not.toMatch(/secret|key|turnstile|cloudflare/);
    // The operator hears of the wrong key (an error), and of an outage (a warning) - never of the proof itself.
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).not.toContain('"p"');
    // (The site's error handler also writes a line for every refused request; only the check's own line is counted.)
    const outageLines = warn.mock.calls.filter(
      (call) => call[1] === 'Cloudflare could not be asked about a bot check',
    );
    expect(outageLines).toHaveLength(1);
    error.mockRestore();
    warn.mockRestore();
  });
});

describe('the check switched off', () => {
  it('has no public key, and lets a request through with no proof', async () => {
    expect(disabledBotCheck.siteKey).toBeNull();
    const res = await request(serverWith(disabledBotCheck)).post('/form');
    expect(res.status).toBe(200);
  });
});

describe('the check the environment describes', () => {
  it('is off when neither key is set', () => {
    const check = createBotCheck({ env: createTestEnv(), logger });
    expect(check.siteKey).toBeNull();
  });

  it('is on when both keys are set: the public key is shown, and a proof is asked of Cloudflare', async () => {
    const env = createTestEnv({
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
      TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AA',
    });
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] })),
    );
    const check = createBotCheck({ env, logger, fetchImpl });
    expect(check.siteKey).toBe('1x00000000000000000000AA');

    const res = await request(serverWith(check)).post('/form').set(BOT_CHECK_HEADER, 'proof');
    expect(res.status).toBe(403);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
