import { DEFAULT_EXCHANGE_NETWORK } from '@app/shared';
import { ConnectionModel, OrderModel, ProposalModel } from './models.js';

/** How many rows of each collection were given the network they already meant (`testnet`). */
export interface NetworkBackfill {
  readonly connections: number;
  readonly orders: number;
  readonly proposals: number;
}

/** The three collections that name a network, with the field that holds it. */
const NETWORK_FIELDS = [
  { key: 'connections', model: ConnectionModel, field: 'account.network' },
  { key: 'orders', model: OrderModel, field: 'network' },
  { key: 'proposals', model: ProposalModel, field: 'network' },
] as const;

/**
 * Writes `testnet` into every bot, order and proposal that was made before the network existed: every one of them was the testnet's, because
 * nothing else could be named. It runs BEFORE the indexes are made (`prepareDatabase`), because the unique index of a sub-account reads what is
 * STORED: a row with no network and a new row with `testnet` and the same id would both pass it, and one account would hold two bots. A default
 * of the schema is not enough either - it is applied to a document that is built, never to a row that is read with `.lean()` or indexed.
 *
 * The collection is written to directly, so no row gets a new `updatedAt`. Safe to run again: the second run finds nothing. Returns the counts.
 */
export const backfillNetwork = async (): Promise<NetworkBackfill> => {
  const counts: Record<string, number> = {};
  for (const { key, model, field } of NETWORK_FIELDS) {
    // `null` matches a field that is missing as well as one that is null.
    const result = await model.collection.updateMany(
      { [field]: null },
      { $set: { [field]: DEFAULT_EXCHANGE_NETWORK } },
    );
    counts[key] = result.modifiedCount;
  }
  return {
    connections: counts['connections'] ?? 0,
    orders: counts['orders'] ?? 0,
    proposals: counts['proposals'] ?? 0,
  };
};

/** A row without a network exists, so the rules that name one (the account's identity, the adapter an order goes to) cannot be applied to it. */
export class NetworkMissingError extends Error {
  /** The collections that hold such a row, by the names the deploy step prints. */
  readonly collections: readonly string[];

  constructor(collections: readonly string[]) {
    super(
      `Rows without a network exist in: ${collections.join(', ')}. Run the index step of the deploy (db:indexes) before starting.`,
    );
    this.name = 'NetworkMissingError';
    this.collections = collections;
  }
}

/**
 * The check a server and the worker make at start in production, beside the indexes: no bot, order or proposal may lack its network. One
 * cheap lookup for each collection. A bot with no network would not be found under the filter that holds it ("the bot is still on the account
 * the order was made for"), so every order of it would be skipped as moved; refusing to start says why instead.
 */
export const assertNetworksFilled = async (): Promise<void> => {
  const lacking: string[] = [];
  for (const { key, model, field } of NETWORK_FIELDS) {
    const row = await model.collection.findOne({ [field]: null }, { projection: { _id: 1 } });
    if (row !== null) lacking.push(key);
  }
  if (lacking.length > 0) throw new NetworkMissingError(lacking);
};
