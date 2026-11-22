import { parseArgs } from 'node:util';
import { webhookAlertSchema, type WebhookAlert } from '@app/shared';

/** An error with a message that is safe to print: it never holds the secret or a value the caller typed. */
export class SenderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SenderError';
  }
}

/** Where the local sender may send: this machine only. The secret must never leave it. */
const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface SenderOptions {
  readonly key: string;
  readonly action: string;
  readonly ticker: string;
  readonly price: string;
  /** The alert's own time; the sender fills in "now" when it is left out. */
  readonly time: string | undefined;
  /** The webhook's address; `undefined` means this machine's API on its usual port. */
  readonly url: string | undefined;
}

/** The options of `pnpm signal:send`. A bare `--` (what pnpm may pass on) is dropped first, since it would end the options. */
export const parseSenderArgs = (argv: readonly string[]): SenderOptions => {
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  let values: Record<string, string | undefined>;
  try {
    values = parseArgs({
      args: [...args],
      strict: true,
      allowPositionals: false,
      options: {
        key: { type: 'string' },
        action: { type: 'string' },
        ticker: { type: 'string' },
        price: { type: 'string' },
        time: { type: 'string' },
        url: { type: 'string' },
      },
    }).values;
  } catch {
    throw new SenderError(USAGE);
  }
  const { key, action, ticker, price, time, url } = values;
  if (key === undefined || action === undefined || ticker === undefined || price === undefined) {
    throw new SenderError(USAGE);
  }
  return { key, action, ticker, price, time, url };
};

export const USAGE =
  'Usage: SIGNAL_SECRET=<the strategy secret> pnpm signal:send -- --key <key> --action buy|sell --ticker <PAIR> --price <price> [--time <ISO time>] [--url <local webhook address>]';

/** Refuses to run anywhere but a developer's machine. */
export const assertNotProduction = (nodeEnv: string | undefined): void => {
  if (nodeEnv === 'production') {
    throw new SenderError('The local sender does not run in production.');
  }
};

/** The webhook address to send to: the one given, or this machine's API; refuses any host that is not this machine. */
export const resolveWebhookUrl = (given: string | undefined, port: string | undefined): string => {
  const url = given ?? `http://localhost:${port ?? '3000'}/api/webhooks/tradingview`;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SenderError('The address is not a valid URL.');
  }
  if (parsed.protocol !== 'http:' || !LOCAL_HOSTS.has(parsed.hostname)) {
    throw new SenderError(
      'The local sender sends only to this machine (http://localhost, 127.0.0.1 or [::1]): the secret never leaves it.',
    );
  }
  return parsed.toString();
};

/**
 * Sends the alert and returns the status and the server's own answer. A redirect is an error, never followed: the body holds the
 * secret, and a server on this machine could send it on to another address.
 */
export const postAlert = async (
  url: string,
  alert: WebhookAlert,
  fetchImpl: typeof fetch = fetch,
): Promise<{ readonly status: number; readonly ok: boolean; readonly text: string }> => {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alert),
    redirect: 'error',
  });
  return { status: response.status, ok: response.ok, text: await response.text() };
};

/** The alert, built and checked with the same schema the route accepts. A field that does not fit is named; its value never is. */
export const buildSenderAlert = (
  options: SenderOptions,
  secret: string | undefined,
  now: Date,
): WebhookAlert => {
  if (secret === undefined || secret.length === 0) {
    throw new SenderError(
      'SIGNAL_SECRET is not set: the secret is read from the environment, never from an argument.',
    );
  }
  const result = webhookAlertSchema.safeParse({
    key: options.key,
    secret,
    action: options.action,
    ticker: options.ticker,
    price: options.price,
    time: options.time ?? now.toISOString(),
  });
  if (!result.success) {
    const fields = [
      ...new Set(result.error.issues.map((issue) => issue.path.join('.') || '(body)')),
    ];
    throw new SenderError(`The alert is not valid: ${fields.join(', ')}.`);
  }
  return result.data;
};
