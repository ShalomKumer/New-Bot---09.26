import type { ExchangeId } from '@app/shared';

/** Credentials as the user gave them. Only ever held in memory, never logged. */
export interface ExchangeCredentials {
  readonly apiKey: string;
  readonly apiSecret: string;
}

/** What we learn by asking the exchange about a key, before we ever trust it. */
export interface ExchangeKeyInfo {
  readonly canTrade: boolean;
  readonly canWithdraw: boolean;
}

/**
 * One exchange's integration. `verifyApiKey` is the only capability this
 * feature needs; order placement, balances, and symbol rules belong to the
 * feature that builds each exchange's real adapter (see docs/bots-connections.md).
 *
 * Throws on any failure to reach or authenticate with the exchange - this port
 * never talks HTTP status codes, so the caller decides how to report that.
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
 * Registers zero or more adapters. Empty at first boot - every `resolve()`
 * returns `undefined` until an exchange feature (e.g. Binance) adds its own
 * adapter to the list passed in from `apps/api/src/app.ts`.
 */
export const createExchangeAdapterRegistry = (
  adapters: readonly ExchangeAdapter[],
): ExchangeAdapterRegistry => {
  const byId = new Map(adapters.map((adapter) => [adapter.id, adapter]));
  return {
    resolve: (id) => byId.get(id),
  };
};
