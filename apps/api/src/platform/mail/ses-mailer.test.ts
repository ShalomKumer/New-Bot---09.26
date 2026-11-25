import type { SendEmailCommandInput } from '@aws-sdk/client-sesv2';
import { describe, expect, it } from 'vitest';
import { createTestEnv } from '../../test/helpers.js';
import { sesConfig, type SesConfig } from '../env.js';
import { createLogger } from '../logger.js';
import { createLetterMailer } from './letter/letter-mailer.js';
import type { Letter } from './letter/letter.types.js';
import type { OutgoingEmail } from './mailer.js';
import { resolveMailer } from './resolve-mailer.js';
import {
  MailDeliveryError,
  createSesClient,
  createSesMailer,
  sesInputFor,
  type SesSender,
} from './ses-mailer.js';

const config: SesConfig = {
  from: 'no-reply@app.example.com',
  region: 'eu-central-1',
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};

const email: OutgoingEmail = {
  to: 'dana@example.test',
  subject: 'אימות כתובת הדוא"ל',
  text: 'שלום דנה, הקישור: https://app.example.com/verify-email?token=SINGLE-USE-TOKEN',
  html: '<p>שלום דנה</p><img src="cid:or-calm" alt="">',
  images: [
    {
      cid: 'or-calm',
      filename: 'or-calm.png',
      contentType: 'image/png',
      content: new Uint8Array([137, 80, 78, 71]),
    },
  ],
};

/** A sender that keeps what it was given, or fails with what it is told to. */
const recordingSender = (
  failure?: unknown,
): SesSender & { readonly inputs: SendEmailCommandInput[] } => {
  const inputs: SendEmailCommandInput[] = [];
  return {
    inputs,
    send: async (input) => {
      inputs.push(input);
      if (failure !== undefined) throw failure;
      return { MessageId: 'x' };
    },
  };
};

/** A logger that keeps every line it is asked to write, to look for what must not be in it. */
const capturingLogger = () => {
  const lines: string[] = [];
  const logger = createLogger(createTestEnv({ LOG_LEVEL: 'info' }), {
    write: (chunk: string) => {
      lines.push(chunk);
    },
  });
  return { logger, written: () => lines.join('') };
};

describe('sesInputFor', () => {
  it('sends from the configured address to the one recipient, text and HTML in UTF-8', () => {
    const input = sesInputFor(email, config.from);

    expect(input.FromEmailAddress).toBe('no-reply@app.example.com');
    expect(input.Destination).toEqual({ ToAddresses: ['dana@example.test'] });
    expect(input.Content?.Simple?.Subject).toEqual({
      Data: 'אימות כתובת הדוא"ל',
      Charset: 'UTF-8',
    });
    expect(input.Content?.Simple?.Body?.Text?.Data).toBe(email.text);
    expect(input.Content?.Simple?.Body?.Text?.Charset).toBe('UTF-8');
    expect(input.Content?.Simple?.Body?.Html).toEqual({ Data: email.html, Charset: 'UTF-8' });
  });

  it('carries the pictures the HTML shows by cid as inline attachments, so nothing is fetched from anywhere', () => {
    const [attachment, ...others] =
      sesInputFor(email, config.from).Content?.Simple?.Attachments ?? [];

    expect(others).toEqual([]);
    expect(attachment).toEqual({
      RawContent: new Uint8Array([137, 80, 78, 71]),
      FileName: 'or-calm.png',
      ContentId: 'or-calm',
      ContentType: 'image/png',
      ContentDisposition: 'INLINE',
      ContentTransferEncoding: 'BASE64',
    });
  });

  it('is plain text alone when the mail has no HTML, and has no attachment when it has no picture', () => {
    const { html: _html, images: _images, ...plain } = email;

    const simple = sesInputFor(plain, config.from).Content?.Simple;

    expect(simple?.Body?.Html).toBeUndefined();
    expect(simple?.Attachments).toBeUndefined();
    expect(simple?.Body?.Text?.Data).toBe(email.text);
  });

  it('names no configuration set and no tag: a mail that names none is tracked by nothing (iron rule L6)', () => {
    const input = sesInputFor(email, config.from);

    expect(Object.keys(input).sort()).toEqual(['Content', 'Destination', 'FromEmailAddress']);
    expect(input.ConfigurationSetName).toBeUndefined();
    expect(input.EmailTags).toBeUndefined();
    expect(JSON.stringify(input)).not.toMatch(/Tracking|OpenTrack|ClickTrack/i);
  });
});

describe('createSesMailer', () => {
  it('hands the mail to SES once, as the request above', async () => {
    const sender = recordingSender();
    const { logger } = capturingLogger();

    await createSesMailer({ config, logger, sender }).send(email);

    expect(sender.inputs).toEqual([sesInputFor(email, config.from)]);
  });

  it('fails with the provider’s name for what went wrong, and says nothing of the mail: no address, subject, text or link', async () => {
    const rejected = Object.assign(new Error('Email address is not verified: dana@example.test'), {
      name: 'MessageRejected',
    });
    const { logger, written } = capturingLogger();

    const error = await createSesMailer({ config, logger, sender: recordingSender(rejected) })
      .send(email)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MailDeliveryError);
    expect((error as MailDeliveryError).reason).toBe('MessageRejected');
    for (const secret of [
      'dana@example.test',
      'SINGLE-USE-TOKEN',
      'אימות',
      config.secretAccessKey,
    ]) {
      expect((error as Error).message, secret).not.toContain(secret);
      expect(written(), secret).not.toContain(secret);
    }
    expect(written()).toContain('MessageRejected');
  });

  it('calls a failure that is not an error `unknown`, and still throws the same kind of error', async () => {
    const { logger, written } = capturingLogger();

    const error = await createSesMailer({ config, logger, sender: recordingSender('boom') })
      .send(email)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MailDeliveryError);
    expect((error as MailDeliveryError).reason).toBe('unknown');
    expect(written()).not.toContain('boom');
  });

  it('makes one call to its sender and does not loop on a failure: the one retry is the client’s own (maxAttempts, below)', async () => {
    const sender = recordingSender(new Error('down'));
    const { logger } = capturingLogger();

    await createSesMailer({ config, logger, sender })
      .send(email)
      .catch(() => undefined);

    expect(sender.inputs).toHaveLength(1);
  });
});

describe('createSesClient', () => {
  it('is given the region and the key, looks for no other, and gives up quickly', async () => {
    const client = createSesClient(config);

    await expect(client.config.region()).resolves.toBe('eu-central-1');
    await expect(client.config.credentials()).resolves.toMatchObject({
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: config.secretAccessKey,
    });
    await expect(client.config.maxAttempts()).resolves.toBe(2);
    client.destroy();
  });
});

describe('a letter through SES', () => {
  const welcome: Letter = {
    to: 'dana@example.test',
    subject: 'ברוכה הבאה',
    preheader: 'נשאר רק לאמת את הכתובת.',
    heading: 'ברוכה הבאה',
    greet: 'דנה',
    lines: [[{ kind: 'text', text: 'נשאר רק לאמת את כתובת הדוא"ל.' }]],
    action: { label: 'אימות הכתובת', url: '/verify-email?token=SINGLE-USE-TOKEN', kind: 'primary' },
    times: [{ kind: 'until', at: new Date('2026-11-26T12:00:00Z') }],
    reason: 'קיבלת את ההודעה כי נרשמת לאתר.',
    or: 'happy',
  };

  it('goes out with Or inside it and its link on the site, and nothing the page would have to fetch', async () => {
    const sender = recordingSender();
    const { logger } = capturingLogger();
    const letters = createLetterMailer({
      mailer: createSesMailer({ config, logger, sender }),
      webAppUrl: 'https://app.example.com',
    });

    await letters.send(welcome);

    const simple = sender.inputs[0]?.Content?.Simple;
    const html = simple?.Body?.Html?.Data ?? '';
    expect(html).toContain('cid:or-happy');
    expect(simple?.Attachments?.map((attachment) => attachment.ContentId)).toContain('or-happy');
    expect(html).toContain('https://app.example.com/verify-email?token=SINGLE-USE-TOKEN');
    // No address in the page but the site's own, and no picture or style fetched from outside.
    expect(html).not.toMatch(/src="https?:/i);
    expect(html).not.toMatch(/<link\b|@import|url\(\s*['"]?https?:/i);
    expect(simple?.Body?.Text?.Data).toContain('https://app.example.com/verify-email?token=');
  });
});

describe('resolveMailer', () => {
  const sesEnv = () =>
    createTestEnv({
      MAIL_FROM: config.from,
      SES_REGION: config.region,
      SES_ACCESS_KEY_ID: config.accessKeyId,
      SES_SECRET_ACCESS_KEY: config.secretAccessKey,
    });

  it('sends through SES when the environment configures it, from the configured address', async () => {
    const sender = recordingSender();
    const env = sesEnv();
    const { logger } = capturingLogger();

    await resolveMailer({ env, logger, sesSender: sender }).send(email);

    expect(sesConfig(env)).toEqual(config);
    expect(sender.inputs).toHaveLength(1);
    expect(sender.inputs[0]?.FromEmailAddress).toBe('no-reply@app.example.com');
  });

  it('writes to the log when nothing configures a provider, as in development, and sends nothing', async () => {
    const sender = recordingSender();
    const { logger, written } = capturingLogger();

    await resolveMailer({ env: createTestEnv(), logger, sesSender: sender }).send(email);

    expect(sender.inputs).toEqual([]);
    expect(written()).toContain('console mailer');
  });

  it('prefers the mailer it is handed, which is how the tests of every other module stay off SES', async () => {
    const sender = recordingSender();
    const handed = { send: async () => undefined };
    const { logger } = capturingLogger();

    const mailer = resolveMailer({ env: sesEnv(), logger, injected: handed, sesSender: sender });

    expect(mailer).toBe(handed);
  });
});
