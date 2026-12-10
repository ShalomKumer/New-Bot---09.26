/** A trade group of Binance's, the whole entry: `TRD_GRP_` and digits, nothing before or after. */
const TRADE_GROUP = /^TRD_GRP_\d+$/;

/**
 * The two fields of `GET /api/v3/account` that say which market an account is on. The type is read as it comes: it is only ever a sign FOR a
 * spot account, so a value that is missing, `null` or not a string just is not that sign - it never makes the whole reply unreadable.
 */
export interface AccountMarketFields {
  readonly permissions: readonly string[];
  readonly accountType?: unknown;
}

/**
 * Whether the account a key belongs to is a spot account (docs/binance-adapter.md, "A spot account"). The classic reply lists `SPOT` among
 * its permissions. An account that Binance has put in a trade group lists the group instead and names its type `SPOT` - the reply of a real
 * sub-account on 2026-12-10 was `accountType: "SPOT"`, `permissions: ["TRD_GRP_082"]` - and that is a spot account too. Nothing wider: a type
 * of `SPOT` with only `MARGIN`, or a group without the type, is not. Whether the account may trade at all (`canTrade`) and whether the key
 * may (its own permissions) are asked by the callers, not here; whether a given symbol is open to the group is the exchange's to say, and it
 * refuses an order on a symbol that is not with a plain `-2010`.
 */
export const isSpotAccount = ({ permissions, accountType }: AccountMarketFields): boolean =>
  permissions.includes('SPOT') ||
  (accountType === 'SPOT' && permissions.some((permission) => TRADE_GROUP.test(permission)));
