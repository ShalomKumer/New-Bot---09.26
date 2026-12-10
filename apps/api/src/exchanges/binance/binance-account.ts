import { z } from 'zod';
import {
  ExchangeAdapterError,
  type ExchangeCredentials,
  type ExchangeKeyInfo,
} from '../adapter.js';
import { isDecimalString, normalizeDecimal } from '../../platform/money/decimal.js';
import { binanceId } from './binance-id.js';
import { readKeyRestrictions, scopeOf } from './binance-key-restrictions.js';
import { readSigned } from './binance-reads.js';
import { BINANCE_TESTNET_BASE_URL, type BinanceHttp } from './binance-http.js';
import { isSpotAccount } from './binance-spot-account.js';

/** One whole key check - including a clock retry - gives up after this, however the calls add up. */
const VERIFICATION_DEADLINE_MS = 15_000;
/** Reading a balance: the same, for one request and its clock retry. */
const BALANCE_DEADLINE_MS = 10_000;

/**
 * Binance keys are letters and digits. Anything else is refused before it can reach a request
 * header, where a stray newline or non-ASCII character would be an injection, or an exception
 * that would read as "the exchange is down".
 */
const API_KEY_SHAPE = /^[A-Za-z0-9]{16,128}$/;

/** True when the credentials have the shape Binance's do: nothing else is ever sent. */
export const hasAcceptableShape = (credentials: ExchangeCredentials): boolean =>
  API_KEY_SHAPE.test(credentials.apiKey) && credentials.apiSecret.length > 0;

/** An asset as Binance names it: capital letters and digits. */
const ASSET_SHAPE = /^[A-Z0-9]{1,20}$/;

// Only the fields we rely on. Binance adds fields over time, so this is not strict; a field we
// rely on that is missing or of the wrong type fails the whole check rather than being guessed.
const accountSchema = z.object({
  canTrade: z.boolean(),
  canWithdraw: z.boolean(),
  uid: binanceId({ atLeast: 1n }),
  permissions: z.array(z.string()),
  // Read only as a sign of a spot account in a trade group (`isSpotAccount`): any value is taken, and only the exact "SPOT" counts, so an odd
  // or missing type never turns a reply that was readable before into `unknown`.
  accountType: z.unknown().optional(),
});

const decimalString = z.string().refine(isDecimalString, 'must be a plain decimal number');
const balancesSchema = z.object({
  balances: z.array(z.object({ asset: z.string(), free: decimalString })),
});

/**
 * The withdrawal flag, as the platform reads it. On the Binance TESTNET the account endpoint reports `canWithdraw: true` for every
 * account (the flag describes the account, the testnet has no withdrawals and no key permissions to set), so the testnet's own
 * answer is ignored there (the user's decision of 2026-11-22, docs/engine.md decision 11). On any other host it is the exchange's
 * own value, so an adapter for the real exchange that reuses this gets the real flag and the rule "refuse a key that can
 * withdraw" stays whole. A reply WITHOUT the flag still fails as `unknown` (the schema requires it): only its value is overridden.
 */
export const accountCanWithdraw = (reported: boolean, baseUrl: string): boolean =>
  baseUrl === BINANCE_TESTNET_BASE_URL ? false : reported;

/** Asks Binance whose account a key is and what it can do (`GET /api/v3/account`, signed). */
export const verifyKey = async (
  http: BinanceHttp,
  credentials: ExchangeCredentials,
): Promise<ExchangeKeyInfo> => {
  if (!hasAcceptableShape(credentials)) throw new ExchangeAdapterError('invalid_credentials');

  const signal = AbortSignal.timeout(VERIFICATION_DEADLINE_MS);
  const body = await readSigned(
    http,
    '/api/v3/account',
    { omitZeroBalances: 'true' },
    credentials,
    signal,
  );
  const account = accountSchema.safeParse(body);
  if (!account.success) throw new ExchangeAdapterError('unknown');

  return {
    accountId: account.data.uid,
    // An account that may not use the spot market cannot run a spot strategy.
    canTrade: account.data.canTrade && isSpotAccount(account.data),
    canWithdraw: accountCanWithdraw(account.data.canWithdraw, http.baseUrl),
  };
};

/**
 * Asks Binance whose account a REAL key is and what the KEY may do. Two signed reads under one deadline: the account (`/api/v3/account`: the
 * uid, and whether the account trades on the spot market) and the key's own permissions (`/sapi/v1/account/apiRestrictions`). The withdrawal flag is
 * read from the KEY - money-moving permissions on - and never from the account, whose own flag is true for an ordinary real account and would
 * refuse every key. `keyScope` says whether the key is one the site may keep: spot trading, nothing else, locked to an address.
 */
export const verifyRealKey = async (
  http: BinanceHttp,
  credentials: ExchangeCredentials,
): Promise<ExchangeKeyInfo> => {
  if (!hasAcceptableShape(credentials)) throw new ExchangeAdapterError('invalid_credentials');

  const signal = AbortSignal.timeout(VERIFICATION_DEADLINE_MS);
  const body = await readSigned(
    http,
    '/api/v3/account',
    { omitZeroBalances: 'true' },
    credentials,
    signal,
  );
  const account = accountSchema.safeParse(body);
  if (!account.success) throw new ExchangeAdapterError('unknown');
  const restrictions = await readKeyRestrictions(http, credentials, signal);

  return {
    accountId: account.data.uid,
    // The account must trade on the spot market AND the key must be allowed to.
    canTrade: account.data.canTrade && isSpotAccount(account.data) && restrictions.spotTrading,
    canWithdraw: restrictions.movesFunds.length > 0,
    keyScope: scopeOf(restrictions),
  };
};

/** The free amount of an asset as a decimal string, `"0"` when the account holds none (`omitZeroBalances` leaves it out). */
export const freeBalance = async (
  http: BinanceHttp,
  credentials: ExchangeCredentials,
  asset: string,
): Promise<string> => {
  if (!hasAcceptableShape(credentials)) throw new ExchangeAdapterError('invalid_credentials');
  if (!ASSET_SHAPE.test(asset)) throw new ExchangeAdapterError('unknown');
  const signal = AbortSignal.timeout(BALANCE_DEADLINE_MS);
  const body = await readSigned(
    http,
    '/api/v3/account',
    { omitZeroBalances: 'true' },
    credentials,
    signal,
  );
  const parsed = balancesSchema.safeParse(body);
  if (!parsed.success) throw new ExchangeAdapterError('unknown');
  const entry = parsed.data.balances.find((balance) => balance.asset === asset);
  return entry === undefined ? '0' : normalizeDecimal(entry.free);
};
