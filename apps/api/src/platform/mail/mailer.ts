import type { Env } from '../env.js';
import type { Logger } from '../logger.js';

/**
 * A picture carried inside the mail and shown by its `cid` (`<img src="cid:...">`): nothing in a mail is fetched from the
 * site or anywhere else (`docs/design/emails.md`, rule 30). A real provider sends it as an inline attachment.
 */
export interface InlineImage {
  readonly cid: string;
  readonly filename: string;
  readonly contentType: 'image/png';
  readonly content: Uint8Array;
}

export interface OutgoingEmail {
  readonly to: string;
  readonly subject: string;
  /** Plain-text body. Every email has one; HTML is an optional extra. */
  readonly text: string;
  readonly html?: string;
  /** The pictures the HTML shows by `cid`, and nothing else. */
  readonly images?: readonly InlineImage[];
}

/**
 * Anything that can deliver an email. The application never talks to a mail
 * provider directly, so swapping providers (or faking one in tests) touches
 * nothing but the factory in `app.ts`.
 */
export interface Mailer {
  /** Delivers one email. Rejects when delivery fails; the caller decides if that matters. */
  send(email: OutgoingEmail): Promise<void>;
}

export class MailerConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MailerConfigurationError';
  }
}

/**
 * Development only: writes the email to the log instead of sending it, so a
 * verification link can be copied from the terminal.
 *
 * It refuses to exist in production. Emails carry secrets (verification and
 * reset links), and a secret in a log file is a leak - so a production process
 * without a real provider must fail at boot, not silently "send" to its logs.
 */
export const createConsoleMailer = ({ env, logger }: { env: Env; logger: Logger }): Mailer => {
  if (env.NODE_ENV === 'production') {
    throw new MailerConfigurationError(
      'A real mail provider is required in production; the console mailer only logs emails',
    );
  }

  return {
    send: async (email) => {
      logger.info(
        { mail: { to: email.to, subject: email.subject, text: email.text } },
        'Email written to the log instead of being sent (console mailer)',
      );
    },
  };
};

/** A mailer for tests: records every email and can be told to fail on demand. */
export interface MemoryMailer extends Mailer {
  readonly sent: readonly OutgoingEmail[];
  /** Every send rejects with this error until `failWith(null)` is called. */
  failWith(error: Error | null): void;
  /** Forgets every recorded email. */
  clear(): void;
}

/** A mailer that keeps what it was asked to send, for tests; it can be told to fail. */
export const createMemoryMailer = (): MemoryMailer => {
  const sent: OutgoingEmail[] = [];
  let failure: Error | null = null;

  return {
    sent,
    send: async (email) => {
      if (failure !== null) throw failure;
      sent.push(email);
    },
    failWith: (error) => {
      failure = error;
    },
    clear: () => {
      sent.length = 0;
    },
  };
};
