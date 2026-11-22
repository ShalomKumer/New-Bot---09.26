import { describe, expect, it, vi } from 'vitest';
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
    const env = createTestEnv({
      NODE_ENV: 'production',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_REDIRECT_URI: 'https://api.example.com/api/auth/google/callback',
      TRADINGVIEW_WEBHOOK_IPS: '52.89.214.238',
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
