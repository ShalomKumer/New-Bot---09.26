import mongoose from 'mongoose';
import type { Env } from '../env.js';
import type { Logger } from '../logger.js';
// The registry guarantees every schema is known before the first index is asked about, whichever entry point calls this.
import './models.js';

/** What one model's indexes lack, or have too many of, against what its schema declares. Names only: never a value. */
export interface IndexDifference {
  readonly model: string;
  /** Declared by the model and not in the database, as `field:direction` lists. */
  readonly missing: readonly string[];
  /** In the database and not declared by the model, by their names. */
  readonly extra: readonly string[];
}

/** An index is missing, so the rules that need it (one order per signal, one bot per sub-account, ...) are not enforced. */
export class MissingIndexesError extends Error {
  readonly differences: readonly IndexDifference[];

  constructor(differences: readonly IndexDifference[]) {
    super(
      `Indexes are missing: ${differences
        .map((difference) => `${difference.model} (${difference.missing.join('; ')})`)
        .join(', ')}. Run the index step of the deploy (db:indexes) before starting.`,
    );
    this.name = 'MissingIndexesError';
    this.differences = differences;
  }
}

/** True for MongoDB's "the collection does not exist" - what asking a model that was never written to for its indexes meets. */
const isCollectionMissing = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { codeName?: unknown }).codeName === 'NamespaceNotFound';

/** `{ a: 1, b: -1 }` as `a:1,b:-1`. */
const keysOf = (spec: Record<string, unknown>): string =>
  Object.entries(spec)
    .map(([field, direction]) => `${field}:${String(direction)}`)
    .join(',');

/**
 * Makes every index the models declare, and drops the ones no model declares. This is the deploy step (`pnpm db:indexes`): production
 * keeps `autoCreate` and `autoIndex` off, so on a new database no index exists until this runs. Safe to run again.
 */
export const prepareDatabase = async (): Promise<void> => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
};

/** Every model whose indexes in the database differ from its schema's, and how. Nothing is created or dropped. */
export const indexDifferences = async (): Promise<IndexDifference[]> => {
  const differences: IndexDifference[] = [];
  for (const model of Object.values(mongoose.models)) {
    // `diffIndexes` reads a collection that does not exist as "nothing there", so a new database lists everything as missing.
    const { toCreate, toDrop } = await model.diffIndexes();
    if (toCreate.length === 0 && toDrop.length === 0) continue;
    differences.push({
      model: model.modelName,
      missing: toCreate.map((spec) => keysOf(spec as Record<string, unknown>)),
      extra: toDrop,
    });
  }
  return differences;
};

/**
 * The check a server and the worker make before they accept anything: refuses when an index is missing, and only says so in the log
 * when one exists that no model declares (the deploy step drops that one; a start never does).
 */
export const assertIndexes = async (logger: Logger): Promise<void> => {
  const differences = await indexDifferences();
  for (const difference of differences) {
    if (difference.extra.length > 0) {
      logger.warn(
        { model: difference.model, indexes: difference.extra },
        'An index exists that no model declares; the next index step drops it',
      );
    }
  }
  const missing = differences.filter((difference) => difference.missing.length > 0);
  if (missing.length > 0) throw new MissingIndexesError(missing);
};

/**
 * `assertIndexes` for the entry points: only in production, where the indexes are built by the deploy step. Elsewhere the driver builds
 * them itself in the background at connect, so a check there would race it.
 */
export const assertIndexesAtBoot = async ({
  env,
  logger,
}: {
  readonly env: Env;
  readonly logger: Logger;
}): Promise<void> => {
  if (env.NODE_ENV !== 'production') return;
  await assertIndexes(logger);
};

/**
 * Every model with its indexes, as lines for the deploy step to print. A model whose collection was never made is said so on its line
 * and does not stop the list - the first deployment's `db:indexes` used to end on it with a failure after it had built everything.
 */
export const describeIndexes = async (): Promise<string[]> => {
  const lines: string[] = [];
  for (const model of Object.values(mongoose.models)) {
    lines.push(`${model.modelName}:`);
    try {
      for (const index of await model.listIndexes()) {
        const flags = [
          index.unique === true ? 'UNIQUE' : null,
          index.sparse === true ? 'sparse' : null,
        ].filter((flag) => flag !== null);
        const keys = keysOf(index.key as Record<string, unknown>);
        lines.push(
          `  - ${String(index.name)} (${keys})${flags.length > 0 ? ` [${flags.join(' ')}]` : ''}`,
        );
      }
    } catch (error) {
      if (!isCollectionMissing(error)) throw error;
      lines.push('  (no collection yet)');
    }
    lines.push('');
  }
  return lines;
};
