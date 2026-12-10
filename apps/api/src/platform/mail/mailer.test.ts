import { describe, expect, it, vi } from 'vitest';
import { TEST_BACKUP_SETTINGS } from '../../test/backup-env.js';
import { createTestEnv } from '../../test/helpers.js';
import type { Logger } from '../logger.js';
import { createConsoleMailer, createMemoryMailer, type OutgoingEmail } from './mailer.js';

const email: OutgoingEmail = {
  to: 'shalom@example.com',
  subject: 'Hello',
  text: 'Visit http://localhost:5173/verify-email?token=abc',
};

const fakeLogger = () => {
  const info = vi.fn();
  return { logger: { info } as unknown as Logger, info };
};

describe('console mailer', () => {
  it('writes the email to the log and never rejects', async () => {
    const { logger, info } = fakeLogger();
    const mailer = createConsoleMailer({ env: createTestEnv(), logger });

    await expect(mailer.send(email)).resolves.toBeUndefined();

    expect(info).toHaveBeenCalledTimes(1);
    const [fields] = info.mock.calls[0] as [Record<string, unknown>];
    expect(fields).toEqual({ mail: { to: email.to, subject: email.subject, text: email.text } });
  });

  it('refuses to be created in production', () => {
    const { logger } = fakeLogger();
    // A complete production environment, which now has a mail provider (SES): the console mailer still refuses to exist there.
    const env = createTestEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://api.example.com',
      WEB_APP_URL: 'https://api.example.com',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_REDIRECT_URI: 'https://api.example.com/api/auth/google/callback',
      TRADINGVIEW_WEBHOOK_IPS: '52.89.214.238',
      TRUST_PROXY_HOPS: '1',
      MAIL_FROM: 'no-reply@example.test',
      SES_REGION: 'eu-central-1',
      SES_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
      SES_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      // Cloudflare's published dummy pair for Turnstile: production asks for the bot check, and these open nothing.
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
      TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
      ...TEST_BACKUP_SETTINGS,
    });

    expect(() => createConsoleMailer({ env, logger })).toThrow(/production/);
  });
});

describe('memory mailer', () => {
  it('records every email in order', async () => {
    const mailer = createMemoryMailer();

    await mailer.send(email);
    await mailer.send({ ...email, subject: 'Second' });

    expect(mailer.sent.map((e) => e.subject)).toEqual(['Hello', 'Second']);
  });

  it('fails on demand and recovers', async () => {
    const mailer = createMemoryMailer();

    mailer.failWith(new Error('provider down'));
    await expect(mailer.send(email)).rejects.toThrow('provider down');
    expect(mailer.sent).toHaveLength(0);

    mailer.failWith(null);
    await expect(mailer.send(email)).resolves.toBeUndefined();
    expect(mailer.sent).toHaveLength(1);
  });

  it('can be cleared between tests', async () => {
    const mailer = createMemoryMailer();
    await mailer.send(email);
    mailer.clear();
    expect(mailer.sent).toHaveLength(0);
  });
});
