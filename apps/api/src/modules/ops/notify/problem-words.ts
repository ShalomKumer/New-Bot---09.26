import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import {
  LOOP_SILENT_AFTER_MS,
  MARKET_DOWN_AFTER_MS,
  SIGNAL_STUCK_AFTER_MS,
  type OpsLoop,
} from '../ops.constants.js';
import type { Problem } from '../watch/problem.types.js';

/** The words the user approved on 2026-12-08 (rows 25 and 26 of `docs/design/emails.md`). */

const minutes = (ms: number): string => String(ms / 60_000);

const LOOP_WORDS: Readonly<Record<OpsLoop, { title: string; subject: string }>> = {
  engine: {
    title: 'הפקודות לא מתקדמות',
    subject: 'התהליך ששולח את הפקודות לבורסה לא סיים',
  },
  account_monitor: { title: 'בדיקת המפתחות נעצרה', subject: 'בדיקת מפתחות הבורסה לא סיימה' },
  balance: { title: 'קריאת היתרות נעצרה', subject: 'קריאת היתרות לא סיימה' },
  mail: { title: 'שליחת המיילים נעצרה', subject: 'תור המיילים לא סיים' },
};

const EXCHANGE_NAMES: Readonly<Record<ExchangeId, string>> = {
  binance: 'ביננס',
  bybit: 'בייביט',
};

const NETWORK_NAMES: Readonly<Record<ExchangeNetwork, string>> = {
  testnet: 'רשת הניסיון',
  mainnet: 'הרשת האמיתית',
};

/** The short name of a problem, for the subject. */
export const titleOf = (problem: Problem): string => {
  switch (problem.kind) {
    case 'loop_silent':
      return LOOP_WORDS[problem.loop].title;
    case 'signals_stuck':
      return 'איתותים מחכים לטיפול';
    case 'mails_given_up':
      return 'מיילים לא נשלחו';
    case 'market_down':
      return 'בורסה לא עונה';
  }
};

/** The one sentence that says what is wrong. */
export const sentenceOf = (problem: Problem): string => {
  switch (problem.kind) {
    case 'loop_silent':
      return `${LOOP_WORDS[problem.loop].subject} סבב יותר מ-${minutes(LOOP_SILENT_AFTER_MS[problem.loop])} דקות.`;
    case 'signals_stuck':
      return `איתותים שהגיעו לפני יותר מ-${minutes(SIGNAL_STUCK_AFTER_MS)} דקות עדיין לא טופלו: ${String(problem.count)}`;
    case 'mails_given_up':
      return `ביממה האחרונה האתר ויתר על מיילים ולא שלח אותם: ${String(problem.count)}`;
    case 'market_down':
      return `הבורסה ${EXCHANGE_NAMES[problem.exchange]} (${NETWORK_NAMES[problem.network]}) לא עונה יותר מ-${minutes(MARKET_DOWN_AFTER_MS)} דקות.`;
  }
};
