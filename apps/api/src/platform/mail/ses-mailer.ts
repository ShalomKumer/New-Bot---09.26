import { SESv2Client, SendEmailCommand, type SendEmailCommandInput } from '@aws-sdk/client-sesv2';
import type { SesConfig } from '../env.js';
import type { Logger } from '../logger.js';
import type { Mailer, OutgoingEmail } from './mailer.js';

/** The one call the mailer makes to SES, so a test can answer for it. */
export interface SesSender {
  send(input: SendEmailCommandInput): Promise<unknown>;
}

/**
 * A mail the provider did not take. `reason` is the provider's own name for what went wrong (`MessageRejected`,
 * `AccountSuspendedException`, `TooManyRequestsException`, ...) and nothing else: no address, no subject, no text of the provider's.
 */
export class MailDeliveryError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`The mail provider did not take the mail (${reason})`);
    this.name = 'MailDeliveryError';
    this.reason = reason;
  }
}

/**
 * The SES client, with the key given in so nothing is looked for in the machine (no profile file, no instance role), a short
 * deadline - a person waits on a request that sends a mail - and one more try for what SES itself calls retryable.
 */
export const createSesClient = (config: SesConfig): SESv2Client =>
  new SESv2Client({
    region: config.region,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    maxAttempts: 2,
    requestHandler: { connectionTimeout: 5_000, requestTimeout: 10_000 },
  });

/**
 * The request SES gets for a mail. Plain text always, HTML when there is some, and the pictures the HTML shows by `cid` as inline
 * attachments (`docs/design/emails.md`, rule 30). No configuration set is named: tracking of opens and clicks lives in a configuration
 * set, so a mail that names none is tracked by nothing, and a single-use link never passes through a redirect of the provider's.
 */
export const sesInputFor = (email: OutgoingEmail, from: string): SendEmailCommandInput => ({
  FromEmailAddress: from,
  Destination: { ToAddresses: [email.to] },
  Content: {
    Simple: {
      Subject: { Data: email.subject, Charset: 'UTF-8' },
      Body: {
        Text: { Data: email.text, Charset: 'UTF-8' },
        ...(email.html !== undefined ? { Html: { Data: email.html, Charset: 'UTF-8' } } : {}),
      },
      ...(email.images !== undefined && email.images.length > 0
        ? {
            Attachments: email.images.map((image) => ({
              RawContent: image.content,
              FileName: image.filename,
              ContentId: image.cid,
              ContentType: image.contentType,
              ContentDisposition: 'INLINE' as const,
              ContentTransferEncoding: 'BASE64' as const,
            })),
          }
        : {}),
    },
  },
});

/** The name SES gave an error, or `unknown`: the only part of it that is ever written down or passed on. */
const reasonOf = (error: unknown): string =>
  error instanceof Error && error.name !== '' ? error.name : 'unknown';

/**
 * Delivers mail through Amazon SES. A failure is logged by its name and thrown as a `MailDeliveryError`; the address, the subject and
 * the body - which can hold a single-use link - are in neither. The caller decides whether a mail that was not sent matters.
 */
export const createSesMailer = ({
  config,
  logger,
  sender,
}: {
  readonly config: SesConfig;
  readonly logger: Logger;
  /** Tests answer for SES; production builds the client from the configuration. */
  readonly sender?: SesSender;
}): Mailer => {
  const send: SesSender =
    sender ??
    (() => {
      const client = createSesClient(config);
      return { send: (input) => client.send(new SendEmailCommand(input)) };
    })();

  return {
    send: async (email) => {
      try {
        await send.send(sesInputFor(email, config.from));
      } catch (error) {
        const reason = reasonOf(error);
        logger.error({ reason }, 'The mail provider did not take a mail');
        throw new MailDeliveryError(reason);
      }
    },
  };
};
