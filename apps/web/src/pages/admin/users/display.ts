/**
 * Lent: the words for a person's status and legal standing are written once, here, for the list of people and one person's page. The
 * labels of the documents, the exchanges and the bots are in `../labels.ts`, which the security log and the consents report read too.
 */
import type { LegalStanding, UserStatus } from '@app/shared';
import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import { formatDay } from '../../../lib/dateTime.js';

export const USER_STATUS_LABELS: Readonly<Record<UserStatus, string>> = {
  active: 'פעיל',
  suspended: 'מושעה',
  closing: 'בסגירה',
};

/** The filter by the documents: whether the product is closed to the account until it accepts. */
export const LEGAL_STANDING_LABELS: Readonly<Record<LegalStanding, string>> = {
  pending: 'לא אישרו את המסמכים בתוקף',
  current: 'אישרו את המסמכים בתוקף',
};

/** The line under a person in the list: since when, the last sign-in, and how many bots. */
export const userMeta = (user: AdminUserSummary): string =>
  `נרשם ב-${formatDay(user.createdAt)}${
    user.lastLoginAt === null
      ? ' · לא נכנס עדיין'
      : ` · כניסה אחרונה ${formatDay(user.lastLoginAt)}`
  }${user.botCount > 0 ? ` · ${String(user.botCount)} בוטים` : ''}`;

export {
  botStatusLabel,
  consentViaLabel,
  documentLabel,
  exchangeLabel,
  pauseReasonLabel,
} from '../labels.js';
