import { afterEach, describe, expect, it, vi } from 'vitest';
import { WEBHOOK_REFUSAL_REASONS, type WebhookRefusalReason } from '@app/shared';
import { createLogger } from '../../platform/logger.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import { createTestEnv, useMemoryMongo } from '../../test/helpers.js';
import { drainOutbox } from '../../test/outbox.js';
import { makeStrategy } from '../../test/webhook-fixtures.js';
import { BotModel } from '../bots/bot.model.js';
import { MailOutboxModel } from '../mail-outbox/outbox.model.js';
import { UserModel } from '../users/user.model.js';
import { MAILED_REFUSAL_REASONS } from './alert-refused-email.js';
import { createRefusalNotifier, REFUSAL_MAIL_INTERVAL_MS } from './refusal-notifier.js';
import { WebhookRefusal } from './webhook-refusal.js';

useMemoryMongo();
afterEach(() => vi.restoreAllMocks());

const env = createTestEnv();

/**
 * A notifier over a clock the test moves; its log lines are collected. The notifier only queues the mails, so `send` drains the outbox into a
 * memory the way the worker's loop would, a second after the clock.
 */
const setup = () => {
  const mailer = createMemoryMailer();
  const lines: string[] = [];
  const logger = createLogger(createTestEnv({ LOG_LEVEL: 'debug' }), {
    write: (chunk: string) => {
      lines.push(chunk);
    },
  });
  const clock = { at: new Date('2026-11-22T10:00:00Z') };
  const notifier = createRefusalNotifier({ logger, now: () => clock.at });
  const send = () => drainOutbox({ mailer, now: () => new Date(clock.at.getTime() + 1_000) });
  return { mailer, notifier, clock, lines, send };
};

const makeUser = (
  email: string,
  role: 'admin' | 'user',
  status: 'active' | 'suspended' | 'closing',
) =>
  UserModel.create({
    email,
    displayName: email.split('@')[0] ?? email,
    role,
    status,
    emailVerified: true,
    googleId: `google-${email}`,
  });

const refusalFor = (key: string, reason: WebhookRefusalReason = 'wrong_secret') =>
  new WebhookRefusal(reason, { key });

describe('the mail about a refused alert', () => {
  it('goes to every active admin, and to nobody else, and is not sent by the notifier itself', async () => {
    const { mailer, notifier, send } = setup();
    await makeStrategy(env);
    await makeUser('one@example.test', 'admin', 'active');
    await makeUser('two@example.test', 'admin', 'active');
    await makeUser('suspended@example.test', 'admin', 'suspended');
    await makeUser('closing@example.test', 'admin', 'closing');
    await makeUser('person@example.test', 'user', 'active');

    await notifier.refused(refusalFor('ichimoku-ada-usdt-4h'));
    expect(mailer.sent).toEqual([]);
    expect(await MailOutboxModel.countDocuments({ kind: 'alert_refused' })).toBe(2);
    await send();

    expect(mailer.sent.map((mail) => mail.to).sort()).toEqual([
      'one@example.test',
      'two@example.test',
    ]);
  });

  it('does not go to an admin whose address is not verified', async () => {
    const { mailer, notifier, send } = setup();
    await makeStrategy(env);
    await makeUser('verified@example.test', 'admin', 'active');
    await UserModel.create({
      email: 'unverified@example.test',
      displayName: 'unverified',
      role: 'admin',
      status: 'active',
      emailVerified: false,
      googleId: 'google-unverified',
    });

    await notifier.refused(refusalFor('ichimoku-ada-usdt-4h'));
    await send();

    expect(mailer.sent.map((mail) => mail.to)).toEqual(['verified@example.test']);
  });

  it('names the strategy and the reason, and links to the security log on our own site', async () => {
    const { mailer, notifier, send } = setup();
    await makeStrategy(env);
    await makeUser('one@example.test', 'admin', 'active');

    await notifier.refused(refusalFor('ichimoku-ada-usdt-4h', 'symbol_mismatch'));
    await send();

    const mail = mailer.sent[0]!;
    expect(mail.subject).toBe('התראה מ-TradingView נדחתה: "Ichimoku ADA 4h"');
    expect(mail.text).toContain('הסימבול שבהתראה אינו הסימבול של האסטרטגיה');
    expect(mail.text).toContain(`${env.WEB_APP_URL}/admin/audit`);
  });

  it('keeps in the outbox the ids, the reason and the moment of the refusal - no address', async () => {
    const { notifier, clock } = setup();
    const strategy = await makeStrategy(env);
    const admin = await makeUser('one@example.test', 'admin', 'active');

    await notifier.refused(refusalFor('ichimoku-ada-usdt-4h', 'symbol_mismatch'));

    const row = await MailOutboxModel.findOne({}).lean();
    expect(row).toMatchObject({
      kind: 'alert_refused',
      userId: admin._id,
      subjectId: strategy._id,
      reason: 'symbol_mismatch',
      occurredAt: clock.at,
    });
    expect(JSON.stringify(row)).not.toContain('one@example.test');
  });

  it('is queued once an hour for a strategy, however many alerts are refused', async () => {
    const { mailer, notifier, clock, send } = setup();
    await makeStrategy(env);
    await makeUser('one@example.test', 'admin', 'active');
    const refusal = refusalFor('ichimoku-ada-usdt-4h');

    await notifier.refused(refusal);
    await notifier.refused(refusal);
    clock.at = new Date(clock.at.getTime() + REFUSAL_MAIL_INTERVAL_MS - 1);
    await notifier.refused(refusal);
    await send();
    expect(mailer.sent).toHaveLength(1);

    clock.at = new Date(clock.at.getTime() + 1);
    await notifier.refused(refusal);
    await send();
    expect(mailer.sent).toHaveLength(2);
  });

  it('is queued once even when many refusals arrive at the same moment (one atomic claim)', async () => {
    const { mailer, notifier, send } = setup();
    await makeStrategy(env);
    await makeUser('one@example.test', 'admin', 'active');
    const refusal = refusalFor('ichimoku-ada-usdt-4h');

    await Promise.all(Array.from({ length: 12 }, () => notifier.refused(refusal)));
    await send();

    expect(mailer.sent).toHaveLength(1);
  });

  it('is throttled per strategy: another strategy is mailed at once', async () => {
    const { mailer, notifier, send } = setup();
    await makeStrategy(env, { key: 'strategy-one' });
    await makeStrategy(env, { key: 'strategy-two' });
    await makeUser('one@example.test', 'admin', 'active');

    await notifier.refused(refusalFor('strategy-one'));
    await notifier.refused(refusalFor('strategy-two'));
    await send();

    expect(mailer.sent).toHaveLength(2);
  });

  it.each(WEBHOOK_REFUSAL_REASONS.filter((reason) => !MAILED_REFUSAL_REASONS.includes(reason)))(
    'is not sent for the reason %s, which says nothing about a strategy',
    async (reason) => {
      const { notifier } = setup();
      const strategy = await makeStrategy(env);
      await makeUser('one@example.test', 'admin', 'active');

      await notifier.refused(refusalFor('ichimoku-ada-usdt-4h', reason));
      await notifier.refused(new WebhookRefusal(reason));

      expect(await MailOutboxModel.countDocuments({})).toBe(0);
      // ...and it does not use up the strategy's hour either.
      expect((await BotModel.findById(strategy._id))?.lastRefusalAlertAt).toBeUndefined();
    },
  );

  it('is sent for every reason that names a strategy that exists', async () => {
    for (const reason of MAILED_REFUSAL_REASONS) {
      const { mailer, notifier, send } = setup();
      await makeStrategy(env);
      await makeUser('one@example.test', 'admin', 'active');

      await notifier.refused(refusalFor('ichimoku-ada-usdt-4h', reason));
      await send();

      expect(mailer.sent, reason).toHaveLength(1);
      await BotModel.deleteMany({});
      await UserModel.deleteMany({});
      await MailOutboxModel.deleteMany({});
    }
  });

  it('is not sent for a key that no strategy has, and writes nothing', async () => {
    const { notifier } = setup();
    await makeUser('one@example.test', 'admin', 'active');

    await notifier.refused(refusalFor('no-such-strategy'));

    expect(await MailOutboxModel.countDocuments({})).toBe(0);
    expect(await BotModel.countDocuments()).toBe(0);
  });

  it('keeps a mail the provider refused for later instead of losing it, and never shows the address in the log', async () => {
    const { mailer, notifier, lines, send } = setup();
    await makeStrategy(env);
    await makeUser('victim@example.test', 'admin', 'active');
    mailer.failWith(new Error('SMTP refused victim@example.test'));

    await expect(notifier.refused(refusalFor('ichimoku-ada-usdt-4h'))).resolves.toBeUndefined();
    const failed = await send();

    expect(failed.retried).toBeGreaterThan(0);
    expect(mailer.sent).toEqual([]);
    expect(await MailOutboxModel.countDocuments({ status: 'queued' })).toBe(1);
    expect(lines.join('')).not.toContain('victim@example.test');
  });

  it('does not reject when the outbox cannot be written, and logs the kind of failure but not the address', async () => {
    const { notifier, lines } = setup();
    await makeStrategy(env);
    await makeUser('victim@example.test', 'admin', 'active');
    vi.spyOn(MailOutboxModel, 'insertMany').mockRejectedValue(
      Object.assign(new Error('write refused for victim@example.test'), {
        name: 'MongoNetworkError',
      }),
    );

    await expect(notifier.refused(refusalFor('ichimoku-ada-usdt-4h'))).resolves.toBeUndefined();

    const logged = lines.join('');
    expect(logged).toContain('MongoNetworkError');
    expect(logged).not.toContain('victim@example.test');
  });

  it('does not reject when there is no admin to tell', async () => {
    const { notifier } = setup();
    await makeStrategy(env);

    await expect(notifier.refused(refusalFor('ichimoku-ada-usdt-4h'))).resolves.toBeUndefined();

    expect(await MailOutboxModel.countDocuments({})).toBe(0);
  });

  it('keeps the field of the throttle out of the strategy as the API shows it', async () => {
    const { notifier } = setup();
    const strategy = await makeStrategy(env);
    await notifier.refused(refusalFor('ichimoku-ada-usdt-4h'));

    const stored = await BotModel.findById(strategy._id);
    expect(stored?.lastRefusalAlertAt).toBeInstanceOf(Date);
    expect(JSON.stringify(stored?.toJSON())).not.toContain('lastRefusalAlertAt');
  });
});
