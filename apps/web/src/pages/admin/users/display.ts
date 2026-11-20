/**
 * Lent: the words and the tones for a person's status, their legal standing and the exchanges are written once, here,
 * for the list of people and one person's page. The security log and the consents report read them too.
 */
import type { LegalStanding, UserStatus } from '@app/shared';
import type { BadgeTone } from '../../../components/ui/Badge.js';

export const USER_STATUS_LABELS: Readonly<Record<UserStatus, string>> = {
  active: 'פעיל',
  suspended: 'מושעה',
  closing: 'בסגירה',
};

export const USER_STATUS_TONES: Readonly<Record<UserStatus, BadgeTone>> = {
  active: 'good',
  suspended: 'bad',
  closing: 'attention',
};

/** The filter by the documents: whether the product is closed to the account until it accepts. */
export const LEGAL_STANDING_LABELS: Readonly<Record<LegalStanding, string>> = {
  pending: 'לא אישרו את המסמכים בתוקף',
  current: 'אישרו את המסמכים בתוקף',
};

export {
  botStatusLabel,
  consentViaLabel,
  documentLabel,
  exchangeLabel,
  pauseReasonLabel,
} from '../labels.js';
