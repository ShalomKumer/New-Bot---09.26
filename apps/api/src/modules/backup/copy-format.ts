import { mongo } from 'mongoose';
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION } from './backup.constants.js';
import { BackupError } from './backup.errors.js';

const { EJSON } = mongo.BSON;

/** The first line of a copy: what it is, when it was made and from which database. */
export interface CopyHeader {
  readonly format: typeof BACKUP_FORMAT;
  readonly version: typeof BACKUP_FORMAT_VERSION;
  readonly createdAt: string;
  readonly database: string;
}

/** What one line of a copy says: the header, one document of a collection, or the last line with the count of every collection. */
export type CopyLine =
  | { readonly kind: 'header'; readonly header: CopyHeader }
  | { readonly kind: 'document'; readonly collection: string; readonly document: mongo.Document }
  | { readonly kind: 'end'; readonly counts: Readonly<Record<string, number>> };

/** The header line of a copy made at `createdAt` from the database `database`. */
export const headerLine = (createdAt: Date, database: string): string =>
  JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_FORMAT_VERSION,
    createdAt: createdAt.toISOString(),
    database,
  });

/**
 * One document as one line. Canonical extended JSON (`relaxed: false`): a 64-bit integer stays a 64-bit integer, a Decimal128 a Decimal128
 * and a Date a Date, so the restored value is the stored one, byte for byte - the plain JSON would round a 19-digit number.
 */
export const documentLine = (collection: string, document: mongo.Document): string =>
  `{"c":${JSON.stringify(collection)},"d":${EJSON.stringify(document, { relaxed: false })}}`;

/** The last line: how many documents each collection gave. A copy without it was cut short. */
export const endLine = (counts: Readonly<Record<string, number>>): string =>
  JSON.stringify({ end: true, counts });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads one line of a copy. A line that is not one of the three kinds is `bad-line`, said without quoting it. */
export const parseLine = (line: string): CopyLine => {
  // Plain JSON first: the header and the last line are plain, and only the `d` of a document line is extended JSON (parsing the whole line as
  // extended JSON would turn every plain number into an Int32).
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new BackupError('bad-line', 'A line of the copy is not valid');
  }
  if (!isRecord(parsed)) throw new BackupError('bad-line', 'A line of the copy is not valid');

  if (parsed.end === true && isRecord(parsed.counts)) {
    const counts: Record<string, number> = {};
    for (const [name, count] of Object.entries(parsed.counts)) {
      if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
        throw new BackupError('bad-line', 'The last line of the copy is not valid');
      }
      counts[name] = count;
    }
    return { kind: 'end', counts };
  }
  if (typeof parsed.c === 'string' && isRecord(parsed.d)) {
    try {
      return {
        kind: 'document',
        collection: parsed.c,
        document: EJSON.deserialize(parsed.d, { relaxed: false }),
      };
    } catch {
      throw new BackupError('bad-line', 'A line of the copy is not valid');
    }
  }
  if (parsed.format === BACKUP_FORMAT) {
    if (
      parsed.version !== BACKUP_FORMAT_VERSION ||
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.database !== 'string'
    ) {
      throw new BackupError('unknown-format', 'The copy has a layout this version cannot read');
    }
    return {
      kind: 'header',
      header: {
        format: BACKUP_FORMAT,
        version: BACKUP_FORMAT_VERSION,
        createdAt: parsed.createdAt,
        database: parsed.database,
      },
    };
  }
  throw new BackupError('bad-line', 'A line of the copy is not valid');
};
