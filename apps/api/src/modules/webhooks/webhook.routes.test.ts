import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ALERT_PLACEHOLDERS, WEBHOOK_REFUSAL_REASONS, buildAlertMessage } from '@app/shared';
import { createApp } from '../../app.js';
import { createLogger } from '../../platform/logger.js';
import { createTestEnv, useMemoryMongo, waitForAuditCount } from '../../test/helpers.js';
import { WEBHOOK_SECRET, alertBody, isoAt, makeStrategy } from '../../test/webhook-fixtures.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { SignalModel } from '../signals/signal.model.js';

useMemoryMongo();

const URL = '/api/webhooks/tradingview';
const env = createTestEnv();

/** An app whose log lines are collected, so a test can search them for what must never be there. */
const appWithLog = () => {
  const lines: string[] = [];
  const logEnv = createTestEnv({ LOG_LEVEL: 'debug' });
  const logger = createLogger(logEnv, {
    write: (chunk: string) => {
      lines.push(chunk);
    },
  });
  return { app: createApp({ env: logEnv, logger, isDatabaseConnected: () => true }), lines };
};

const app = createApp({
  env,
  logger: createLogger(env),
  isDatabaseConnected: () => true,
});

/** The one answer every refusal gets. */
const REFUSED = {
  error: { code: 'WEBHOOK_REFUSED', message: 'The alert was refused' },
};

const send = (body: unknown, target = app) =>
  request(target).post(URL).set('Content-Type', 'application/json').send(JSON.stringify(body));

describe('POST /api/webhooks/tradingview - an alert that is accepted', () => {
  it('records one pending signal and answers at once', async () => {
    const strategy = await makeStrategy(env);
    const before = Date.now();

    const res = await send(alertBody());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const signals = await SignalModel.find({});
    expect(signals).toHaveLength(1);
    const signal = signals[0]!;
    expect(signal.botId.toString()).toBe(strategy._id.toString());
    expect(signal.status).toBe('pending');
    expect(signal.action).toBe('buy');
    expect(signal.symbol).toBe('ADAUSDT');
    expect(signal.attempts).toBe(0);
    // The price is kept as the string TradingView wrote it.
    expect(signal.price).toBe('0.45120');
    expect(signal.receivedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('keeps the alert for a dispute, without the secret', async () => {
    await makeStrategy(env);
    const body = alertBody();

    await send(body);

    const signal = (await SignalModel.findOne({}))!;
    expect(signal.rawPayload).toEqual({
      key: body.key,
      action: body.action,
      ticker: body.ticker,
      price: body.price,
      time: body.time,
    });
    expect(JSON.stringify(signal.toObject())).not.toContain(WEBHOOK_SECRET);
  });

  it('answers a duplicate like a success and writes nothing more', async () => {
    await makeStrategy(env);
    const body = alertBody();

    const first = await send(body);
    const again = await send(body);

    expect(first.status).toBe(200);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(await SignalModel.countDocuments()).toBe(1);
  });

  it('sees the same moment written another way as the same alert', async () => {
    await makeStrategy(env);
    const moment = new Date(Date.now() - 1000);
    const withoutMillis = moment.toISOString().replace(/\.\d{3}Z$/, 'Z');
    const withMillis = withoutMillis.replace('Z', '.000Z');

    await send(alertBody({ time: withoutMillis }));
    await send(alertBody({ time: withMillis }));

    expect(await SignalModel.countDocuments()).toBe(1);
  });

  it('writes a second signal for another action or another moment', async () => {
    await makeStrategy(env);
    const time = isoAt(-5000);

    await send(alertBody({ time, action: 'buy' }));
    await send(alertBody({ time, action: 'sell' }));
    await send(alertBody({ time: isoAt(-4000), action: 'buy' }));

    expect(await SignalModel.countDocuments()).toBe(3);
  });

  it('accepts an alert from within the freshness window on either side', async () => {
    await makeStrategy(env);

    expect((await send(alertBody({ time: isoAt(-4 * 60_000) }))).status).toBe(200);
    expect((await send(alertBody({ time: isoAt(30_000) }))).status).toBe(200);
  });

  it('accepts the strategy’s coin priced in another kind of dollar, and the signal keeps the strategy’s own pair', async () => {
    await makeStrategy(env);
    const body = alertBody({ ticker: 'ADAUSDD' });

    expect((await send(body)).status).toBe(200);

    const signal = (await SignalModel.findOne({}))!;
    expect(signal.symbol).toBe('ADAUSDT');
    // What TradingView wrote is kept for a dispute, as it came.
    expect(signal.rawPayload).toMatchObject({ ticker: 'ADAUSDD' });
  });

  it('is accepted when the message the site shows is pasted into TradingView and TradingView fills it in', async () => {
    await makeStrategy(env);
    // What the create page and the rotation show, with what TradingView writes for each placeholder at the close of a candle.
    const shown = buildAlertMessage('ichimoku-ada-usdt-4h', WEBHOOK_SECRET);
    const filled = shown
      .replace(ALERT_PLACEHOLDERS.action, 'sell')
      .replace(ALERT_PLACEHOLDERS.ticker, 'ADAUSDT')
      .replace(ALERT_PLACEHOLDERS.price, '0.45120')
      .replace(ALERT_PLACEHOLDERS.time, new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));

    const res = await request(app).post(URL).set('Content-Type', 'application/json').send(filled);

    expect(res.status).toBe(200);
    expect((await SignalModel.findOne({}))?.action).toBe('sell');
  });

  it('answers with no RateLimit headers, which would tell a stranger how much is left', async () => {
    await makeStrategy(env);

    const accepted = await send(alertBody());
    const refused = await send(alertBody({ key: 'no-such-strategy' }));

    for (const res of [accepted, refused]) {
      expect(Object.keys(res.headers).filter((name) => /ratelimit/i.test(name))).toEqual([]);
    }
  });

  it('answers with no-store and sets no cookie', async () => {
    await makeStrategy(env);

    const res = await send(alertBody());

    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

describe('POST /api/webhooks/tradingview - an alert that is refused', () => {
  /** Each case: what is sent and the reason the security log is to hold. */
  const CASES: readonly (readonly [
    string,
    (typeof WEBHOOK_REFUSAL_REASONS)[number],
    () => Promise<request.Response>,
  ])[] = [
    ['an unknown key', 'unknown_strategy', () => send(alertBody({ key: 'no-such-strategy' }))],
    ['a wrong secret', 'wrong_secret', () => send(alertBody({ secret: `${WEBHOOK_SECRET}x` }))],
    [
      'a secret of another length',
      'wrong_secret',
      () => send(alertBody({ secret: 'x'.repeat(20) })),
    ],
    [
      'a ticker that is not the strategy’s',
      'symbol_mismatch',
      () => send(alertBody({ ticker: 'BTCUSDT' })),
    ],
    [
      'the strategy’s coin priced in something that is not a dollar',
      'symbol_mismatch',
      () => send(alertBody({ ticker: 'ADAEUR' })),
    ],
    [
      'another coin whose name starts with the strategy’s',
      'symbol_mismatch',
      () => send(alertBody({ ticker: 'ADAXUSDT' })),
    ],
    [
      'an alert older than five minutes',
      'alert_too_old',
      () => send(alertBody({ time: isoAt(-6 * 60_000) })),
    ],
    [
      'an alert from the future',
      'alert_in_future',
      () => send(alertBody({ time: isoAt(2 * 60_000) })),
    ],
    [
      'a placeholder that was not filled in',
      'invalid_alert',
      () => send(alertBody({ action: ALERT_PLACEHOLDERS.action })),
    ],
    [
      'a field the schema does not know',
      'invalid_alert',
      () => send({ ...alertBody(), size: '100' }),
    ],
    ['a missing field', 'invalid_alert', () => send({ key: 'ichimoku-ada-usdt-4h' })],
    [
      'a key that is an operator object',
      'invalid_alert',
      () => send(alertBody({ key: { $ne: null } })),
    ],
    [
      'a secret that is an operator object',
      'invalid_alert',
      () => send(alertBody({ secret: { $ne: '' } })),
    ],
    ['an array', 'invalid_alert', () => send([alertBody()])],
    ['a price of zero', 'invalid_alert', () => send(alertBody({ price: '0' }))],
    [
      'a body that is not JSON',
      'not_json',
      () => request(app).post(URL).set('Content-Type', 'text/plain').send('buy ADAUSDT'),
    ],
    [
      'JSON sent as plain text',
      'not_json',
      () =>
        request(app).post(URL).set('Content-Type', 'text/plain').send(JSON.stringify(alertBody())),
    ],
    [
      'a broken JSON body',
      'not_json',
      () =>
        request(app)
          .post(URL)
          .set('Content-Type', 'application/json')
          .send(`{"key":"ichimoku-ada-usdt-4h","secret":"${WEBHOOK_SECRET}"`),
    ],
    [
      'an empty body',
      'invalid_alert',
      () => request(app).post(URL).set('Content-Type', 'application/json').send(''),
    ],
    [
      'a body over 100 kb',
      'body_too_large',
      () => send({ ...alertBody(), padding: 'x'.repeat(120_000) }),
    ],
  ];

  it.each(CASES)(
    'answers %s with the one answer, and writes no signal',
    async (_name, _reason, run) => {
      await makeStrategy(env);

      const res = await run();

      expect(res.status).toBe(400);
      expect(res.body).toEqual(REFUSED);
      expect(await SignalModel.countDocuments()).toBe(0);
    },
  );

  it.each(CASES)('records %s in the security log with its reason', async (_name, reason, run) => {
    await makeStrategy(env);
    const start = new Date();

    await run();

    await waitForAuditCount(
      {
        action: 'webhook.refused',
        outcome: 'failure',
        'metadata.reason': reason,
        createdAt: { $gte: start },
      },
      1,
    );
  });

  it.each(['draft', 'paused', 'retired'] as const)(
    'refuses an alert for a strategy that is %s, like any other refusal',
    async (status) => {
      await makeStrategy(env, { status });
      const start = new Date();

      const res = await send(alertBody());

      expect(res.status).toBe(400);
      expect(res.body).toEqual(REFUSED);
      expect(await SignalModel.countDocuments()).toBe(0);
      await waitForAuditCount(
        {
          action: 'webhook.refused',
          'metadata.reason': 'strategy_not_active',
          createdAt: { $gte: start },
        },
        1,
      );
    },
  );

  it('does not tell a wrong secret from an unknown key from an inactive strategy', async () => {
    await makeStrategy(env, { key: 'active-one', status: 'active' });
    await makeStrategy(env, { key: 'paused-one', status: 'paused', symbol: 'ADAUSDT' });

    const answers = await Promise.all([
      send(alertBody({ key: 'nobody-home' })),
      send(alertBody({ key: 'active-one', secret: 'a-wrong-secret-of-some-length' })),
      send(alertBody({ key: 'paused-one' })),
    ]);

    for (const answer of answers) {
      expect(answer.status).toBe(answers[0]!.status);
      expect(answer.text).toBe(answers[0]!.text);
      // ...and the same headers too, so a header cannot tell them apart.
      for (const name of ['content-type', 'content-length', 'cache-control']) {
        expect(answer.headers[name], name).toBe(answers[0]!.headers[name]);
      }
    }
  });

  it('names the strategy in the log when the refusal is about one that exists, and not otherwise', async () => {
    const strategy = await makeStrategy(env);
    const start = new Date();

    await send(alertBody({ secret: 'a-wrong-secret-of-some-length' }));
    await send(alertBody({ key: 'nobody-home' }));
    await waitForAuditCount({ action: 'webhook.refused', createdAt: { $gte: start } }, 2);

    const wrong = await AuditLogModel.findOne({ 'metadata.reason': 'wrong_secret' });
    const unknown = await AuditLogModel.findOne({ 'metadata.reason': 'unknown_strategy' });
    expect(wrong?.targetType).toBe('bot');
    expect(wrong?.targetId).toBe(strategy._id.toString());
    expect(unknown?.targetId).toBeUndefined();
  });

  it('never writes the secret, nor the body, into the security log', async () => {
    await makeStrategy(env);
    const start = new Date();

    await send(alertBody({ secret: `${WEBHOOK_SECRET}-wrong` }));
    await send(alertBody({ ticker: 'BTCUSDT' }));
    await waitForAuditCount({ action: 'webhook.refused', createdAt: { $gte: start } }, 2);

    const rows = JSON.stringify(await AuditLogModel.find({}).lean());
    expect(rows).not.toContain('SENTINEL');
    expect(rows).not.toContain('0.45120');
  });

  it('is not the answer of a missing page: only POST is served', async () => {
    const res = await request(app).get(URL);

    expect(res.status).toBe(404);
  });
});

describe('the secret in the logs', () => {
  it('is in no log line, for an accepted alert, a refused one, a broken body and an oversized one', async () => {
    await makeStrategy(env);
    const { app: logged, lines } = appWithLog();
    const secret = WEBHOOK_SECRET;

    await send(alertBody(), logged);
    await send(alertBody({ secret: `${secret}-wrong` }), logged);
    await send(alertBody({ ticker: 'BTCUSDT' }), logged);
    await request(logged)
      .post(URL)
      .set('Content-Type', 'application/json')
      .send(`{"key":"ichimoku-ada-usdt-4h","secret":"${secret}"`);
    await send({ ...alertBody(), padding: 'x'.repeat(120_000) }, logged);
    await request(logged)
      .post(URL)
      .set('Content-Type', 'text/plain')
      .send(JSON.stringify(alertBody()));

    expect(lines.length).toBeGreaterThan(0);
    const everything = lines.join('');
    expect(everything).not.toContain('SENTINEL');
    expect(everything).not.toContain(secret);
  });
});
