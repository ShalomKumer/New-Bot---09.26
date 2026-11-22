import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createLogger } from '../../platform/logger.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import { createTestEnv, useMemoryMongo } from '../../test/helpers.js';
import { WEBHOOK_SECRET, alertBody, makeStrategy } from '../../test/webhook-fixtures.js';
import { UserModel } from '../users/user.model.js';

useMemoryMongo();

const URL = '/api/webhooks/tradingview';
const env = createTestEnv();

const buildApp = () => {
  const mailer = createMemoryMailer();
  const app = createApp({
    env,
    logger: createLogger(env),
    isDatabaseConnected: () => true,
    mailer,
  });
  return { app, mailer };
};

const send = (app: ReturnType<typeof buildApp>['app'], body: unknown) =>
  request(app).post(URL).set('Content-Type', 'application/json').send(JSON.stringify(body));

const makeAdmin = () =>
  UserModel.create({
    email: 'operator@example.test',
    displayName: 'מפעיל',
    role: 'admin',
    status: 'active',
    emailVerified: true,
    googleId: 'google-operator',
  });

describe('the operator is told when an alert for a strategy is refused', () => {
  it('mails the admins once an hour for a strategy, and the answer to TradingView is the same one', async () => {
    const { app, mailer } = buildApp();
    await makeStrategy(env);
    await makeAdmin();

    const first = await send(app, alertBody({ secret: `${WEBHOOK_SECRET}-wrong` }));
    const second = await send(app, alertBody({ secret: `${WEBHOOK_SECRET}-wrong-again` }));

    expect(first.status).toBe(400);
    expect(second.status).toBe(400);
    expect(second.body).toEqual(first.body);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    // Give a second mail the time it would have taken, then count again.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.to).toBe('operator@example.test');
    expect(mailer.sent[0]?.text).toContain('הסוד שבהתראה אינו הסוד של האסטרטגיה');
  });

  it('never puts the secret, the wrong one that was sent, or the price in the mail', async () => {
    const { app, mailer } = buildApp();
    await makeStrategy(env);
    await makeAdmin();

    await send(app, alertBody({ secret: 'the-wrong-secret-SENTINEL-0000', price: '0.45120' }));

    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    const everything = JSON.stringify(mailer.sent);
    expect(everything).not.toContain('SENTINEL');
    expect(everything).not.toContain(WEBHOOK_SECRET);
    expect(everything).not.toContain('0.45120');
  });

  it('is sent for a message of the right key whose shape is broken, the usual mistake of an indicator', async () => {
    const { app, mailer } = buildApp();
    await makeStrategy(env);
    await makeAdmin();

    const res = await send(app, alertBody({ action: '{{strategy.order.action}}' }));

    expect(res.status).toBe(400);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    expect(mailer.sent[0]?.text).toContain('placeholder');
  });

  it('is not sent for an alert that is accepted, nor for an unknown key, nor for a broken body', async () => {
    const { app, mailer } = buildApp();
    await makeStrategy(env);
    await makeAdmin();

    expect((await send(app, alertBody())).status).toBe(200);
    expect((await send(app, alertBody({ key: 'no-such-strategy' }))).status).toBe(400);
    await request(app)
      .post(URL)
      .set('Content-Type', 'application/json')
      .send('{"key": "ichimoku-ada-usdt-4h"');
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(mailer.sent).toHaveLength(0);
  });

  it('does not slow the answer to TradingView: a mail that fails changes nothing', async () => {
    const { app, mailer } = buildApp();
    await makeStrategy(env);
    await makeAdmin();
    mailer.failWith(new Error('provider down'));

    const res = await send(app, alertBody({ secret: 'a-wrong-secret-of-some-length' }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'WEBHOOK_REFUSED', message: 'The alert was refused' },
    });
  });
});
