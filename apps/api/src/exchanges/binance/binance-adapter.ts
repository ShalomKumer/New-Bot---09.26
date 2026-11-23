import { z } from 'zod';
import {
  ExchangeAdapterError,
  type ExchangeAdapterFailureReason,
  type ExchangeCredentials,
  type ExchangeKeyInfo,
  type ExchangeKeyVerifier,
} from '../adapter.js';
import { signQuery } from './sign.js';

/**
 * The Binance Spot TESTNET, and nothing else. Deliberately a constant and not an option: a
 * mistyped setting must not be able to send an API key and its signature to some other host.
 * Reaching the real exchange is a separate feature (see docs/binance-adapter.md): it needs the
 * key-restrictions endpoint, which the testnet does not have.
 */
export const BINANCE_TESTNET_BASE_URL = 'https://testnet.binance.vision';

/** One whole check - including a clock retry - gives up after this, however the calls add up. */
const VERIFICATION_DEADLINE_MS = 15_000;
/** How far our clock may be from Binance's before it refuses a signed request. */
const RECV_WINDOW_MS = 5_000;

/**
 * Binance keys are letters and digits. Anything else is refused before it can reach a request
 * header, where a stray newline or non-ASCII character would be an injection, or an exception
 * that would read as "the exchange is down".
 */
const API_KEY_SHAPE = /^[A-Za-z0-9]{16,128}$/;

/** Binance error codes that mean "this key, signature or permission is not accepted". */
const CREDENTIAL_ERROR_CODES: ReadonlySet<number> = new Set([-1022, -2008, -2014, -2015]);
/** `-1021`: the timestamp we sent is outside `recvWindow` of Binance's clock. */
const CLOCK_ERROR_CODE = -1021;

// Only the fields we rely on. Binance adds fields over time, so this is not strict; a field we
// rely on that is missing or of the wrong type fails the whole check rather than being guessed.
const accountSchema = z.object({
  canTrade: z.boolean(),
  canWithdraw: z.boolean(),
  uid: z.number().int().positive().safe(),
  permissions: z.array(z.string()),
});
const errorBodySchema = z.object({ code: z.number().int() });
const serverTimeSchema = z.object({ serverTime: z.number().int().positive().safe() });

export interface BinanceAdapterDependencies {
  /** Injected so tests can stand in for Binance. */
  readonly fetchImpl?: typeof fetch;
  /** Injected so tests control the clock. */
  readonly now?: () => number;
}

type Failure = ExchangeAdapterFailureReason | 'clock';

/**
 * The Binance Spot adapter (testnet). It asks the exchange who owns the key
 * (`GET /api/v3/account`, signed) and reports the account's uid and what the key can do.
 *
 * Errors carry only a static classification. Nothing from the request (key, signature) or from
 * Binance's reply text is ever put on an error, so nothing here can leak into a log.
 */
export const createBinanceAdapter = ({
  fetchImpl = fetch,
  now = Date.now,
}: BinanceAdapterDependencies = {}): ExchangeKeyVerifier => {
  const call = async (
    url: string,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<Response> => {
    try {
      return await fetchImpl(url, {
        method: 'GET',
        headers,
        // A signed request must go to the one host we chose; a redirect would carry it elsewhere.
        redirect: 'error',
        signal,
      });
    } catch {
      throw new ExchangeAdapterError('unreachable');
    }
  };

  /**
   * The body as JSON, or `undefined` if what arrived is not JSON. Anything else going wrong while
   * reading it - the deadline passing, the connection dropping mid-reply - is an exchange that did
   * not finish answering, not an answer we could not understand.
   */
  const readJson = async (response: Response): Promise<unknown> => {
    try {
      return await response.json();
    } catch (error) {
      if (error instanceof SyntaxError) return undefined;
      throw new ExchangeAdapterError('unreachable');
    }
  };

  const failureOf = async (response: Response): Promise<Failure | undefined> => {
    if (response.ok) return undefined;

    const body = errorBodySchema.safeParse(await readJson(response));
    const code = body.success ? body.data.code : undefined;
    if (code === CLOCK_ERROR_CODE) return 'clock';
    if (code !== undefined && CREDENTIAL_ERROR_CODES.has(code)) return 'invalid_credentials';

    if (response.status === 401) return 'invalid_credentials';
    // Rate limited (429), banned for it (418), blocked by the edge (403), refused for the region
    // we are hosted in (451), or Binance is down. None of that says anything about the key.
    if (
      response.status === 429 ||
      response.status === 418 ||
      response.status === 403 ||
      response.status === 451 ||
      response.status >= 500
    ) {
      return 'unreachable';
    }
    return 'unknown';
  };

  const requestAccount = (
    credentials: ExchangeCredentials,
    timestamp: number,
    signal: AbortSignal,
  ) => {
    const query = new URLSearchParams({
      omitZeroBalances: 'true',
      recvWindow: String(RECV_WINDOW_MS),
      timestamp: String(timestamp),
    }).toString();
    const signature = signQuery(query, credentials.apiSecret);
    return call(
      `${BINANCE_TESTNET_BASE_URL}/api/v3/account?${query}&signature=${signature}`,
      { 'X-MBX-APIKEY': credentials.apiKey },
      signal,
    );
  };

  const serverTime = async (signal: AbortSignal): Promise<number> => {
    const response = await call(`${BINANCE_TESTNET_BASE_URL}/api/v3/time`, {}, signal);
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new ExchangeAdapterError('unreachable');
    }
    const parsed = serverTimeSchema.safeParse(await readJson(response));
    if (!parsed.success) throw new ExchangeAdapterError('unknown');
    return parsed.data.serverTime;
  };

  return {
    id: 'binance',

    async verifyApiKey(credentials): Promise<ExchangeKeyInfo> {
      if (!API_KEY_SHAPE.test(credentials.apiKey) || credentials.apiSecret.length === 0) {
        throw new ExchangeAdapterError('invalid_credentials');
      }

      const signal = AbortSignal.timeout(VERIFICATION_DEADLINE_MS);

      let response = await requestAccount(credentials, now(), signal);
      let failure = await failureOf(response);

      if (failure === 'clock') {
        // Our clock is off. Say it again in Binance's own time, once.
        response = await requestAccount(credentials, await serverTime(signal), signal);
        failure = await failureOf(response);
        // Still off: that is not the key's fault and not the user's, so it is worth retrying.
        if (failure === 'clock') throw new ExchangeAdapterError('unreachable');
      }
      if (failure !== undefined) throw new ExchangeAdapterError(failure);

      const account = accountSchema.safeParse(await readJson(response));
      if (!account.success) throw new ExchangeAdapterError('unknown');

      return {
        accountId: String(account.data.uid),
        // A key that may not use the spot market cannot run a spot strategy.
        canTrade: account.data.canTrade && account.data.permissions.includes('SPOT'),
        canWithdraw: account.data.canWithdraw,
      };
    },
  };
};
