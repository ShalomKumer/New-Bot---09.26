import { describe, expect, it } from 'vitest';
import { WEBHOOK_REFUSAL_REASONS, type WebhookRefusalReason } from '@app/shared';
import { createLogger } from '../../platform/logger.js';
import { createLetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import { createTestEnv, useMemoryMongo } from '../../test/helpers.js';
import { makeStrategy } from '../../test/webhook-fixtures.js';
import { BotModel } from '../bots/bot.model.js';
import { UserModel } from '../users/user.model.js';
import { MAILED_REFUSAL_REASONS } from './alert-refused-email.js';
import { createRefusalNotifier, REFUSAL_MAIL_INTERVAL_MS } from './refusal-notifier.js';
import { WebhookRefusal } from './webhook-refusal.js';

useMemoryMongo();

const env = createTestEnv();

/** A notifier over a memory mailer and a clock the test moves; its log lines are collected. */
const setup = () => {
  const mailer = createMemoryMailer();
  const lines: string[] = [];
  const logger = createLogger(createTestEnv({ LOG_LEVEL: 'debug' }), {
    write: (chunk: string) => {
      lines.push(chunk);
    },
  });
  const clock = { at: new Date('2026-11-22T10:00:00Z') };
  const notifier = createRefusalNotifier({
    env,
    logger,
    mailer: createLetterMailer({ mailer, webAppUrl: env.WEB_APP_URL }),
    now: () => clock.at,
  });
  return { mailer, notifier, clock, lines };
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
  it('goes to every active admin, and to nobody else', async () => {
    const { mailer, notifier } = setup();
    await makeStrategy(env);
    await makeUser('one@example.test', 'admin', 'active');
    await makeUser('two@example.test', 'admin', 'active');
    await makeUser('suspended@example.test', 'admin', 'suspended');
    await makeUser('closing@example.test', 'admin', 'closing');
    await makeUser('person@example.test', 'user', 'active');

    await notifier.refused(refusalFor('ichimoku-ada-usdt-4h'));

    expect(mailer.sent.map((mail) => mail.to).sort()).toEqual([
      'one@example.test',
      'two@example.test',
    ]);
  });

  it('does not go to an admin whose address is not verified', async () => {
    const { mailer, notifier } = setup();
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

    expect(mailer.sent.map((mail) => mail.to)).toEqual(['verified@example.test']);
  });

  it('names the strategy and the reason, and links to the security log on our own site', async () => {
    const { mailer, notifier } = setup();
    await makeStrategy(env);
    await makeUser('one@example.test', 'admin', 'active');

    await notifier.refused(refusalFor('ichimoku-ada-usdt-4h', 'symbol_mismatch'));

    const mail = mailer.sent[0]!;
    expect(mail.subject).toBe('התראה מ-TradingView נדחתה: "Ichimoku ADA 4h"');
    expect(mail.text).toContain('הסימבול שבהתראה אינו הסימבול של האסטרטגיה');
    expect(mail.text).toContain(`${env.WEB_APP_URL}/admin/audit`);
  });

  it('is sent once an hour for a strategy, however many alerts are refused', async () => {
    const { mailer, notifier, clock } = setup();
    await makeStrategy(env);
    await makeUser('one@example.test', 'admin', 'active');
    const refusal = refusalFor('ichimoku-ada-usdt-4h');

    await notifier.refused(refusal);
    await notifier.refused(refusal);
    clock.at = new Date(clock.at.getTime() + REFUSAL_MAIL_INTERVAL_MS - 1);
    await notifier.refused(refusal);
    expect(mailer.sent).toHaveLength(1);

    clock.at = new Date(clock.at.getTime() + 1);
    await notifier.refused(refusal);
    expect(mailer.sent).toHaveLength(2);
  });

  it('is sent once even when many refusals arrive at the same moment (one atomic claim)', async () => {
    const { mailer, notifier } = setup();
    await makeStrategy(env);
    await makeUser('one@example.test', 'admin', 'active');
    const refusal = refusalFor('ichimoku-ada-usdt-4h');

    await Promise.all(Array.from({ length: 12 }, () => notifier.refused(refusal)));

    expect(mailer.sent).toHaveLength(1);
  });

  it('is throttled per strategy: another strategy is mailed at once', async () => {
    const { mailer, notifier } = setup();
    await makeStrategy(env, { key: 'strategy-one' });
    await makeStrategy(env, { key: 'strategy-two' });
    await makeUser('one@example.test', 'admin', 'active');

    await notifier.refused(refusalFor('strategy-one'));
    await notifier.refused(refusalFor('strategy-two'));

    expect(mailer.sent).toHaveLength(2);
  });

  it.each(WEBHOOK_REFUSAL_REASONS.filter((reason) => !MAILED_REFUSAL_REASONS.includes(reason)))(
    'is not sent for the reason %s, which says nothing about a strategy',
    async (reason) => {
      const { mailer, notifier } = setup();
      const strategy = await makeStrategy(env);
      await makeUser('one@example.test', 'admin', 'active');

      await notifier.refused(refusalFor('ichimoku-ada-usdt-4h', reason));
      await notifier.refused(new WebhookRefusal(reason));

      expect(mailer.sent).toHaveLength(0);
      // ...and it does not use up the strategy's hour either.
      expect((await BotModel.findById(strategy._id))?.lastRefusalAlertAt).toBeUndefined();
    },
  );

  it('is sent for every reason that names a strategy that exists', async () => {
    for (const reason of MAILED_REFUSAL_REASONS) {
      const { mailer, notifier } = setup();
      await makeStrategy(env);
      await makeUser('one@example.test', 'admin', 'active');

      await notifier.refused(refusalFor('ichimoku-ada-usdt-4h', reason));

      expect(mailer.sent, reason).toHaveLength(1);
      await BotModel.deleteMany({});
      await UserModel.deleteMany({});
    }
  });

  it('is not sent for a key that no strategy has, and writes nothing', async () => {
    const { mailer, notifier } = setup();
    await makeUser('one@example.test', 'admin', 'active');

    await notifier.refused(refusalFor('no-such-strategy'));

    expect(mailer.sent).toHaveLength(0);
    expect(await BotModel.countDocuments()).toBe(0);
  });

  it('does not reject when the provider fails, and logs the kind of failure but not the address', async () => {
    const { mailer, notifier, lines } = setup();
    await makeStrategy(env);
    await makeUser('victim@example.test', 'admin', 'active');
    mailer.failWith(new Error('SMTP refused victim@example.test'));

    await expect(notifier.refused(refusalFor('ichimoku-ada-usdt-4h'))).resolves.toBeUndefined();

    const logged = lines.join('');
    expect(logged).toContain('Some refused-alert emails could not be sent');
    expect(logged).not.toContain('victim@example.test');
  });

  it('does not reject when there is no admin to tell', async () => {
    const { mailer, notifier } = setup();
    await makeStrategy(env);

    await expect(notifier.refused(refusalFor('ichimoku-ada-usdt-4h'))).resolves.toBeUndefined();

    expect(mailer.sent).toHaveLength(0);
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
