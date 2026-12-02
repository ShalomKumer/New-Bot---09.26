/**
 * The words the operator's screens share for what the account holds: the documents, where a consent was given, a bot's state and the
 * exchanges. Written once, here, and read by the list of people, one person's page, the security log and the consents report. Nothing
 * here draws: a file that draws belongs to a look, and these are used by pages of the new look.
 */
import { EXCHANGE_NAMES, exchangeIdSchema } from '@app/shared';
import { labelOr } from '../../lib/labels.js';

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
  key_rejected: 'הבורסה דחתה את המפתח',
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
