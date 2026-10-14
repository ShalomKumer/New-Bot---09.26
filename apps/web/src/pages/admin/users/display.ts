import { EXCHANGE_NAMES, exchangeIdSchema, type UserStatus } from '@app/shared';
import type { BadgeTone } from '../../../components/Badge.js';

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

/** A value the table does not know (a newer API than this page) is shown as it came, never hidden. */
const labelOr = (labels: Readonly<Record<string, string>>, key: string): string =>
  (Object.hasOwn(labels, key) ? labels[key] : undefined) ?? key;

export const documentLabel = (document: string): string => labelOr(DOCUMENT_LABELS, document);
export const consentViaLabel = (via: string): string => labelOr(CONSENT_VIA_LABELS, via);
export const botStatusLabel = (status: string): string => labelOr(BOT_STATUS_LABELS, status);
export const pauseReasonLabel = (reason: string): string => labelOr(PAUSE_REASON_LABELS, reason);

export const exchangeLabel = (exchange: string): string => {
  const known = exchangeIdSchema.safeParse(exchange);
  return known.success ? EXCHANGE_NAMES[known.data] : exchange;
};
