import type { Types } from 'mongoose';
import { legalPendingOf } from '../legal/legal-state.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { REASON_PATTERN } from './admin-users.constants.js';
import type { RawUser } from './admin-users.projection.js';
import type { AdminUserSummary } from './admin-users.types.js';

/** Escapes a text for use inside a regular expression: what was typed in the search is matched literally. */
export const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A date as the answer carries it (ISO text), or null when there is none. */
export const iso = (date: Date | null | undefined): string | null =>
  date === undefined || date === null ? null : date.toISOString();

/** The short `reason` of a log entry's free-form metadata, if it has one of the shape the product writes. */
export const reasonOf = (metadata: unknown): string | null => {
  if (typeof metadata !== 'object' || metadata === null) return null;
  const reason = (metadata as Record<string, unknown>)['reason'];
  return typeof reason === 'string' && REASON_PATTERN.test(reason) ? reason : null;
};

/** One person as the list shows them, from the account fields the projection let through. */
export const summaryOf = (raw: RawUser, botCount: number): AdminUserSummary => ({
  id: raw._id.toString(),
  email: raw.email,
  displayName: raw.displayName,
  role: raw.role,
  status: raw.status,
  emailVerified: raw.emailVerified,
  twoFactorEnabled: raw.twoFactorEnabled,
  signIn: { password: raw.hasPassword, google: raw.hasGoogle },
  termsVersion: raw.termsVersion ?? null,
  privacyVersion: raw.privacyVersion ?? null,
  // The gate's own rule (`requireLegalConsent`): nothing pending. Not a copy of it that could drift.
  legalCurrent: legalPendingOf(raw).length === 0,
  botCount,
  createdAt: raw.createdAt.toISOString(),
  lastLoginAt: iso(raw.lastLoginAt),
});

/** How many bots each of these people has: one query for a whole page, not one per row. */
export const botCountsOf = async (ids: readonly Types.ObjectId[]): Promise<Map<string, number>> => {
  if (ids.length === 0) return new Map();
  const rows = await ConnectionModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { userId: { $in: ids } } },
    { $group: { _id: '$userId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [row._id.toString(), row.count]));
};
