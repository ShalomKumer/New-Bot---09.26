import type { ExchangeId } from '@app/shared';

/** Credentials as the user gave them. Only ever held in memory, never logged. */
export interface ExchangeCredentials {
  readonly apiKey: string;
  readonly apiSecret: string;
}

/** What we learn by asking the exchange about a key, before we ever trust it. */
export interface ExchangeKeyInfo {
  /**
   * The exchange's own stable id for the account the key belongs to (Binance: `uid`). This, not
   * anything the user typed, is what says two connections are the same sub-account. It must be
   * canonical - the same account always yields the same string (no leading zeros, no case
   * variants) - because a unique index compares it as text. At most 64 characters.
   */
  readonly accountId: string;
  readonly canTrade: boolean;
  readonly canWithdraw: boolean;
}

/**
 * Why `verifyApiKey` failed, so the caller can react differently to each:
 * - `unreachable` - the exchange couldn't be reached at all. Worth retrying.
 * - `invalid_credentials` - the exchange understood the request and said no.
 * - `unknown` - anything else (malformed response, adapter bug).
 *
 * An adapter MAY throw a plain `Error` instead when it can't classify the
 * failure; callers treat that the same as `unknown`.
 */
export type ExchangeAdapterFailureReason = 'unreachable' | 'invalid_credentials' | 'unknown';

export class ExchangeAdapterError extends Error {
  readonly reason: ExchangeAdapterFailureReason;

  constructor(reason: ExchangeAdapterFailureReason, message?: string) {
    super(message ?? `Exchange adapter failed: ${reason}`);
    this.name = 'ExchangeAdapterError';
    this.reason = reason;
  }
}

/**
 * One exchange's integration. `verifyApiKey` is the only capability this
 * feature needs; order placement, balances, and symbol rules belong to the
 * feature that builds each exchange's real adapter (see docs/bots-connections.md).
 *
 * Throws on any failure to reach or authenticate with the exchange - ideally
 * an `ExchangeAdapterError` with a `reason`, so the caller can decide how to
 * report that (e.g. "unreachable" deserves a retryable answer, not "your key
 * is wrong").
 */
export interface ExchangeAdapter {
  readonly id: ExchangeId;
  verifyApiKey(credentials: ExchangeCredentials): Promise<ExchangeKeyInfo>;
}

export interface ExchangeAdapterRegistry {
  /** `undefined` when no adapter has been wired up for that exchange yet. */
  resolve(id: ExchangeId): ExchangeAdapter | undefined;
}

/**
 * Registers zero or more adapters - the ones a deployment has switched on (see
 * `configured-adapters.ts`). Every `resolve()` returns `undefined` for an exchange that has none.
 */
export const createExchangeAdapterRegistry = (
  adapters: readonly ExchangeAdapter[],
): ExchangeAdapterRegistry => {
  const byId = new Map<ExchangeId, ExchangeAdapter>();
  for (const adapter of adapters) {
    if (byId.has(adapter.id)) {
      throw new Error(`Two adapters were registered for the same exchange: ${adapter.id}`);
    }
    byId.set(adapter.id, adapter);
  }

  return {
    resolve: (id) => byId.get(id),
  };
};
