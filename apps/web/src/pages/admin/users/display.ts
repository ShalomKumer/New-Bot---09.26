/**
 * Lent: the words and the tones for a person's status, their legal standing and the exchanges are written once, here,
 * for the list of people and one person's page. The security log and the consents report read them too.
 */
import { EXCHANGE_NAMES, exchangeIdSchema, type LegalStanding, type UserStatus } from '@app/shared';
import type { BadgeTone } from '../../../components/ui/Badge.js';
import { labelOr } from '../../../lib/labels.js';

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

const DOCUMENT_LABELS: Readonly<Record<string, string>> = {
  terms: 'תנאי שימוש',
  privacy: 'מדיניות פרטיות',
  risk: 'גילוי סיכון',
};

const CONSENT_VIA_LABELS: Readonly<Record<string, string>> = {
  register: 'בהרשמה',
  accept: 'במסך האישור',
  bot_start: 'בהפעלת בוט',
};

const BOT_STATUS_LABELS: Readonly<Record<string, string>> = {
  active: 'פעיל',
  paused: 'מושהה',
  disabled: 'מנוטרל',
};

const PAUSE_REASON_LABELS: Readonly<Record<string, string>> = {
  strategy_deactivated: 'האסטרטגיה כובתה',
};

/** A document of the consents in words; one this page has no words for is shown as it came. */
export const documentLabel = (document: string): string => labelOr(DOCUMENT_LABELS, document);
/** Where a consent was given, in words. */
export const consentViaLabel = (via: string): string => labelOr(CONSENT_VIA_LABELS, via);
/** A bot's state in words. */
export const botStatusLabel = (status: string): string => labelOr(BOT_STATUS_LABELS, status);
/** Why a bot is paused, in words. */
export const pauseReasonLabel = (reason: string): string => labelOr(PAUSE_REASON_LABELS, reason);

/** An exchange in words; one this page does not know is shown as it came. */
export const exchangeLabel = (exchange: string): string => {
  const known = exchangeIdSchema.safeParse(exchange);
  return known.success ? EXCHANGE_NAMES[known.data] : exchange;
};
