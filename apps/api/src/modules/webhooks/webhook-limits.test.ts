import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createErrorHandler } from '../../platform/http/error-handler.js';
import { createLogger } from '../../platform/logger.js';
import { createTestEnv, useMemoryMongo, waitForAuditCount } from '../../test/helpers.js';
import { alertBody, isoAt, makeStrategy } from '../../test/webhook-fixtures.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { createAuditService } from '../audit/audit.service.js';
import { SignalModel } from '../signals/signal.model.js';
import type { WebhookLimits } from './alert-limits.js';
import { createWebhookRouter } from './webhook.routes.js';
import { createWebhookService } from './webhook.service.js';

useMemoryMongo();

const URL = '/api/webhooks/tradingview';
const TRADINGVIEW_IP = '203.0.113.5';
const STRANGER_IP = '198.51.100.7';

/** The webhook router alone, with the limits and the addresses a test chooses; `X-Forwarded-For` says who is calling. */
const lines: string[] = [];
const buildApp = (envOverrides: Record<string, string>, limits: WebhookLimits) => {
  const env = createTestEnv({ LOG_LEVEL: 'debug', ...envOverrides });
  const logger = createLogger(env, {
    write: (chunk: string) => {
      lines.push(chunk);
    },
  });
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    '/api/webhooks',
    createWebhookRouter({
      env,
      logger,
      service: createWebhookService({ env, logger }),
      audit: createAuditService(logger),
      limits,
    }),
  );
  app.use(createErrorHandler(logger));
  return { app, env };
};

const sendFrom = (app: express.Express, ip: string, body: unknown) =>
  request(app)
    .post(URL)
    .set('X-Forwarded-For', ip)
    .set('Content-Type', 'application/json')
    .send(JSON.stringify(body));

/** A valid alert that no earlier one in the test duplicates. */
let counter = 0;
const freshAlert = (overrides: Record<string, unknown> = {}) => {
  counter += 1;
  return alertBody({ time: isoAt(-counter * 1000), ...overrides });
};

describe('the limit per strategy', () => {
  it('stops a strategy at its limit and leaves another strategy alone', async () => {
    const { app, env } = buildApp({}, { alertsPerKey: 3, refusalsPerIp: 1000 });
    await makeStrategy(env, { key: 'strategy-one' });
    await makeStrategy(env, { key: 'strategy-two' });

    for (let i = 0; i < 3; i += 1) {
      expect(
        (await sendFrom(app, TRADINGVIEW_IP, freshAlert({ key: 'strategy-one' }))).status,
      ).toBe(200);
    }
    const over = await sendFrom(app, TRADINGVIEW_IP, freshAlert({ key: 'strategy-one' }));
    const other = await sendFrom(app, TRADINGVIEW_IP, freshAlert({ key: 'strategy-two' }));

    expect(over.status).toBe(429);
    // The dropped alert is written down, with the strategy's key and nothing of the alert.
    expect(lines.join('')).toContain('dropped by the per-strategy limit');
    expect(lines.join('')).not.toContain('SENTINEL');
    expect(over.body).toEqual({
      error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' },
    });
    expect(other.status).toBe(200);
    expect(await SignalModel.countDocuments()).toBe(4);
  });

  it('is not used up by a burst of alerts that fail at the same moment, and tells nothing about the key', async () => {
    const { app, env } = buildApp({}, { alertsPerKey: 3, refusalsPerIp: 1000 });
    await makeStrategy(env);

    // Forty at once, all with a wrong secret: every one is a plain refusal, none is a 429 (which would show the key exists).
    const burst = await Promise.all(
      Array.from({ length: 40 }, () =>
        sendFrom(app, TRADINGVIEW_IP, freshAlert({ secret: 'wrong-secret-of-some-length' })),
      ),
    );
    expect(burst.map((res) => res.status)).toEqual(Array<number>(40).fill(400));

    // ...and the strategy's own alert, right after, still gets through.
    expect((await sendFrom(app, TRADINGVIEW_IP, freshAlert())).status).toBe(200);
  });

  it('counts the alerts that were accepted, not the ones that were refused', async () => {
    const { app, env } = buildApp({}, { alertsPerKey: 3, refusalsPerIp: 1000 });
    await makeStrategy(env);

    // A stranger who knows the (public) key cannot use up its quota with alerts that fail.
    for (let i = 0; i < 10; i += 1) {
      const refused = await sendFrom(
        app,
        TRADINGVIEW_IP,
        freshAlert({ secret: 'wrong-secret-of-some-length' }),
      );
      expect(refused.status).toBe(400);
    }

    for (let i = 0; i < 3; i += 1) {
      expect((await sendFrom(app, TRADINGVIEW_IP, freshAlert())).status).toBe(200);
    }
  });
});

describe('the limit on refusals per address', () => {
  it('stops an address that keeps being refused', async () => {
    const { app, env } = buildApp({}, { alertsPerKey: 1000, refusalsPerIp: 3 });
    await makeStrategy(env);

    for (let i = 0; i < 3; i += 1) {
      expect(
        (await sendFrom(app, STRANGER_IP, freshAlert({ key: 'no-such-strategy' }))).status,
      ).toBe(400);
    }
    const blocked = await sendFrom(app, STRANGER_IP, freshAlert());

    expect(blocked.status).toBe(429);
    expect(await SignalModel.countDocuments()).toBe(0);
    // Another address is not affected.
    expect((await sendFrom(app, '198.51.100.8', freshAlert())).status).toBe(200);
  });

  it('counts the addresses of one IPv6 /64 network as one caller', async () => {
    const { app, env } = buildApp({}, { alertsPerKey: 1000, refusalsPerIp: 3 });
    await makeStrategy(env);

    for (let i = 0; i < 3; i += 1) {
      const res = await sendFrom(
        app,
        `2001:db8:0:1::${String(i + 1)}`,
        freshAlert({ key: 'no-such-strategy' }),
      );
      expect(res.status).toBe(400);
    }
    // A fourth address of the same network is stopped; one of another network is not.
    expect((await sendFrom(app, '2001:db8:0:1:aaaa::9', freshAlert())).status).toBe(429);
    expect((await sendFrom(app, '2001:db8:0:2::1', freshAlert())).status).toBe(200);
  });

  it('never counts an address whose alerts are accepted', async () => {
    const { app, env } = buildApp({}, { alertsPerKey: 1000, refusalsPerIp: 3 });
    await makeStrategy(env);

    for (let i = 0; i < 10; i += 1) {
      expect((await sendFrom(app, STRANGER_IP, freshAlert())).status).toBe(200);
    }
  });
});

describe('the allowlist of addresses', () => {
  const allowlisted = { TRADINGVIEW_WEBHOOK_IPS: `${TRADINGVIEW_IP},34.212.75.30` };

  it('refuses an address that is not on the list, with a reason of its own', async () => {
    const { app, env } = buildApp(allowlisted, { alertsPerKey: 1000, refusalsPerIp: 1000 });
    await makeStrategy(env);
    const start = new Date();

    const res = await sendFrom(app, STRANGER_IP, freshAlert());

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'WEBHOOK_REFUSED', message: 'The alert was refused' },
    });
    expect(await SignalModel.countDocuments()).toBe(0);
    await waitForAuditCount(
      {
        action: 'webhook.refused',
        'metadata.reason': 'ip_not_allowed',
        ip: STRANGER_IP,
        createdAt: { $gte: start },
      },
      1,
    );
  });

  it('refuses before it reads the body: a broken body from a stranger is an address refusal', async () => {
    const { app, env } = buildApp(allowlisted, { alertsPerKey: 1000, refusalsPerIp: 1000 });
    await makeStrategy(env);
    const start = new Date();

    await request(app)
      .post(URL)
      .set('X-Forwarded-For', STRANGER_IP)
      .set('Content-Type', 'application/json')
      .send('{"key": broken');

    await waitForAuditCount(
      {
        action: 'webhook.refused',
        'metadata.reason': 'ip_not_allowed',
        createdAt: { $gte: start },
      },
      1,
    );
    expect(await AuditLogModel.countDocuments({ 'metadata.reason': 'not_json' })).toBe(0);
  });

  it('accepts an address on the list, and the same address in IPv4-in-IPv6 form', async () => {
    const { app, env } = buildApp(allowlisted, { alertsPerKey: 1000, refusalsPerIp: 1000 });
    await makeStrategy(env);

    expect((await sendFrom(app, TRADINGVIEW_IP, freshAlert())).status).toBe(200);
    expect((await sendFrom(app, `::ffff:${TRADINGVIEW_IP}`, freshAlert())).status).toBe(200);
    expect((await sendFrom(app, '34.212.75.30', freshAlert())).status).toBe(200);
  });

  it('never locks TradingView out for the refusals it carries, while a stranger is stopped', async () => {
    const { app, env } = buildApp(allowlisted, { alertsPerKey: 1000, refusalsPerIp: 3 });
    await makeStrategy(env, { key: 'good-strategy' });

    // One strategy with a wrong message sends a stream of refused alerts through TradingView's address...
    for (let i = 0; i < 10; i += 1) {
      expect(
        (await sendFrom(app, TRADINGVIEW_IP, freshAlert({ key: 'broken-strategy' }))).status,
      ).toBe(400);
    }
    // ...and another strategy's alert still gets through from the same address.
    expect((await sendFrom(app, TRADINGVIEW_IP, freshAlert({ key: 'good-strategy' }))).status).toBe(
      200,
    );

    // An address that is not TradingView's is stopped after three refusals.
    for (let i = 0; i < 3; i += 1) {
      expect((await sendFrom(app, STRANGER_IP, freshAlert())).status).toBe(400);
    }
    expect((await sendFrom(app, STRANGER_IP, freshAlert())).status).toBe(429);
  });

  it('is off when no address is given', async () => {
    const { app, env } = buildApp({}, { alertsPerKey: 1000, refusalsPerIp: 1000 });
    await makeStrategy(env);

    expect((await sendFrom(app, STRANGER_IP, freshAlert())).status).toBe(200);
  });
});
