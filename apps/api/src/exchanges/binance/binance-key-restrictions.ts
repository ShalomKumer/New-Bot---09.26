import {
  ExchangeAdapterError,
  type ExchangeCredentials,
  type ExchangeKeyScope,
} from '../adapter.js';
import type { BinanceHttp } from './binance-http.js';
import { readSigned } from './binance-reads.js';

/**
 * What a REAL Binance key may do (`GET /sapi/v1/account/apiRestrictions`, which the testnet does not have). The account's own flags
 * (`canWithdraw` of `/api/v3/account`) describe the account and are true for ordinary real accounts, so they decide nothing about a key: this
 * does. The answer is read as an ALLOWLIST (docs/engine.md, 2026-11-25): a permission is refused unless it is one we know to be harmless, so a
 * permission Binance adds one day is refused until somebody decides it is not dangerous - whatever the new field is called: ANY boolean of
 * the reply that is on and is not listed here counts, not only the names that look like `enable...`.
 */

/** The flags that move money out of the account or between accounts: any of them on makes the key one that "can withdraw". */
const FUNDS_FLAGS: ReadonlySet<string> = new Set([
  'enableWithdrawals',
  'enableInternalTransfer',
  'permitsUniversalTransfer',
]);

/** The permissions a key MAY have. Reading is how the account is looked at; spot trading is what a bot does; the FIX read-only permission reads. */
const HARMLESS_FLAGS: ReadonlySet<string> = new Set([
  'enableReading',
  'enableSpotAndMarginTrading',
  'enableFixReadOnly',
]);

/** Fields a reply must have, as booleans, or the key is not read at all (a field that is gone must never read as "off"). */
const REQUIRED_FLAGS = [
  'ipRestrict',
  'enableSpotAndMarginTrading',
  ...FUNDS_FLAGS,
] as const satisfies readonly string[];

/** A field that is named like a permission (`enable...`, `permits...`): its value must be a boolean, or the reply is not read at all. */
const PERMISSION_NAME = /^(enable|permits)[A-Za-z]{1,40}$/;

/** The name of a field, kept in our own report only when it has the shape of a plain name: anything else is reported as one unnamed permission. */
const REPORTABLE_NAME = /^[A-Za-z][A-Za-z0-9_]{0,60}$/;

export interface KeyRestrictions {
  /** The key can only be used from the addresses it names (our server's). */
  readonly ipLocked: boolean;
  /** The key may trade on the spot market. */
  readonly spotTrading: boolean;
  /** The money-moving permissions that are on (the names of Binance's fields). Empty for a key that cannot move funds. */
  readonly movesFunds: readonly string[];
  /** Every other permission that is on and not known to be harmless: margin, futures, options, portfolio margin, FIX trading, and any unknown one. */
  readonly tooBroad: readonly string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads the permissions of a key out of the reply. Fails closed: a body that is not an object, a required field that is missing or is not a
 * boolean, or a permission field with a value that is not a boolean is `unknown` - never "off".
 */
export const parseKeyRestrictions = (body: unknown): KeyRestrictions => {
  if (!isRecord(body)) throw new ExchangeAdapterError('unknown');
  for (const flag of REQUIRED_FLAGS) {
    if (typeof body[flag] !== 'boolean') throw new ExchangeAdapterError('unknown');
  }

  const movesFunds: string[] = [];
  const tooBroad: string[] = [];
  for (const [name, value] of Object.entries(body)) {
    if (typeof value !== 'boolean') {
      // A field that is called a permission and is not a boolean cannot be read; any other kind of field (a time, a text) is not a permission.
      if (PERMISSION_NAME.test(name)) throw new ExchangeAdapterError('unknown');
      continue;
    }
    if (!value) continue;
    if (FUNDS_FLAGS.has(name)) movesFunds.push(name);
    // `ipRestrict` on is what we ask of a key; it is read below. Every other boolean that is on and not known to be harmless is a permission.
    else if (name !== 'ipRestrict' && !HARMLESS_FLAGS.has(name)) {
      tooBroad.push(REPORTABLE_NAME.test(name) ? name : 'unnamedPermission');
    }
  }

  return {
    ipLocked: body['ipRestrict'] === true,
    spotTrading: body['enableSpotAndMarginTrading'] === true,
    movesFunds,
    tooBroad,
  };
};

/** The one word for what a key's permissions say. A key that moves funds is not a `KeyScope` at all: it is a key that can withdraw. */
export const scopeOf = (restrictions: KeyRestrictions): ExchangeKeyScope => {
  if (restrictions.tooBroad.length > 0) return 'too_broad';
  if (!restrictions.ipLocked) return 'not_ip_restricted';
  return 'verified';
};

/** Asks Binance what the key may do (signed, read only, weight 1). Throws `ExchangeAdapterError` for anything that is not an answer we can use. */
export const readKeyRestrictions = async (
  http: BinanceHttp,
  credentials: ExchangeCredentials,
  signal: AbortSignal,
): Promise<KeyRestrictions> =>
  parseKeyRestrictions(
    await readSigned(http, '/sapi/v1/account/apiRestrictions', {}, credentials, signal),
  );
