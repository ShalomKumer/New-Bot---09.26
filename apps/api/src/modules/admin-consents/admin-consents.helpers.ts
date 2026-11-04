import {
  CURRENT_LEGAL_VERSIONS,
  connectionIsLive,
  connectionStatusSchema,
  legalVersionSchema,
  type AccountLegalDocument,
} from '@app/shared';
import type { AccountGroup, ConsentsReport, DocumentCounts } from './admin-consents.types.js';

/** A bot that runs: the product's own definition (`connectionIsLive`), for a status read from the database. */
export const isLive = (status: string): boolean => {
  const known = connectionStatusSchema.safeParse(status);
  return known.success && connectionIsLive(known.data);
};

/** A count of bots with nothing in it yet: the two lines of the report are filled from this. */
export const emptyBots = (): { total: number; current: number; older: number; none: number } => ({
  total: 0,
  current: 0,
  older: 0,
  none: 0,
});

/** True for a version of the shape the product writes (a date): the only kind that is ever named. */
export const isVersion = (value: unknown): value is string =>
  typeof value === 'string' && legalVersionSchema.safeParse(value).success;

/** How the accounts stand on each document, from the groups the database returned. */
export const documentsOf = (groups: readonly AccountGroup[]): ConsentsReport['documents'] => {
  const stat = (document: AccountLegalDocument): DocumentCounts => {
    let accepted = 0;
    let older = 0;
    let never = 0;
    const named = new Map<string, number>();
    for (const { _id, count } of groups) {
      const version = _id[document] ?? null;
      if (version === null) never += count;
      else if (version === CURRENT_LEGAL_VERSIONS[document]) accepted += count;
      else older += count;
      if (isVersion(version)) named.set(version, (named.get(version) ?? 0) + count);
    }
    return {
      accepted,
      older,
      never,
      versions: [...named]
        .map(([version, count]) => ({ version, count }))
        // Dates of one fixed shape: plain comparison, the same on every host (no locale's collation).
        .sort((a, b) => (a.version < b.version ? 1 : a.version > b.version ? -1 : 0)),
    };
  };
  return { terms: stat('terms'), privacy: stat('privacy') };
};
