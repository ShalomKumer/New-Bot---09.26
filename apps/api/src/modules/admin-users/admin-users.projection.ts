import type { Types } from 'mongoose';
import type { UserRole, UserStatus } from '@app/shared';

/**
 * The ONLY fields of an account that leave the database for the operator's window. An aggregation
 * with an inclusion `$project` returns nothing that is not listed, whatever the schema selects by
 * default - and whether there is a password or a Google sign-in is computed here, so the hash itself
 * never reaches the server's memory. Add a field here only after classifying it
 * (`personal-data-map.ts`) and extending the tripwire in `admin-users.routes.test.ts`.
 */
export const USER_PROJECTION = {
  email: 1,
  emailVerified: 1,
  displayName: 1,
  role: 1,
  status: 1,
  twoFactorEnabled: 1,
  termsVersion: 1,
  privacyVersion: 1,
  lastLoginAt: 1,
  createdAt: 1,
  hasPassword: { $eq: [{ $type: '$passwordHash' }, 'string'] },
  hasGoogle: { $eq: [{ $type: '$googleId' }, 'string'] },
} as const;

/** What the projection above returns for one account: the input of the mapper, `summaryOf` (layer two). */
export interface RawUser {
  readonly _id: Types.ObjectId;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly displayName: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly twoFactorEnabled: boolean;
  readonly termsVersion?: string;
  readonly privacyVersion?: string;
  readonly lastLoginAt?: Date;
  readonly createdAt: Date;
  readonly hasPassword: boolean;
  readonly hasGoogle: boolean;
}
