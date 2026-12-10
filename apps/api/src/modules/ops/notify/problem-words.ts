import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import { HEAVY_LOOKS_PER_HOUR } from '../../admin-looks/admin-looks.constants.js';
import {
  LOOP_SILENT_AFTER_MS,
  MARKET_DOWN_AFTER_MS,
  SIGNAL_STUCK_AFTER_MS,
  type OpsLoop,
} from '../ops.constants.js';
import type { Problem } from '../watch/problem.types.js';

/** The words the user approved on 2026-12-08 (rows 25 and 26 of `docs/design/emails.md`). */

const minutes = (ms: number): string => String(ms / 60_000);

/** What a loop's problem is called, and the sentence that says what is wrong, given how long it may be silent. */
interface LoopWords {
  readonly title: string;
  readonly sentence: (silentAfterMs: number) => string;
}

const hours = (ms: number): string => String(ms / 3_600_000);

/** The sentence of a loop that passes all the time: it did not finish a pass for so many minutes. */
const noPass =
  (subject: string): LoopWords['sentence'] =>
  (ms) =>
    `${subject} סבב יותר מ-${minutes(ms)} דקות.`;

const LOOP_WORDS: Readonly<Record<OpsLoop, LoopWords>> = {
  engine: {
    title: 'הפקודות לא מתקדמות',
    sentence: noPass('התהליך ששולח את הפקודות לבורסה לא סיים'),
  },
  account_monitor: {
    title: 'בדיקת המפתחות נעצרה',
    sentence: noPass('בדיקת מפתחות הבורסה לא סיימה'),
  },
  balance: { title: 'קריאת היתרות נעצרה', sentence: noPass('קריאת היתרות לא סיימה') },
  mail: { title: 'שליחת המיילים נעצרה', sentence: noPass('תור המיילים לא סיים') },
  // The words the user approved on 2026-12-10 (docs/design/emails.md, row 25).
  backup: {
    title: 'עותק הגיבוי לא נוצר',
    sentence: (ms) => `לא נוצר עותק של מסד הנתונים כבר יותר מ-${hours(ms)} שעות.`,
  },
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
    case 'admin_looks_heavy':
      return 'צפיות רבות בנתוני אנשים';
  }
};

/** The one sentence that says what is wrong. */
export const sentenceOf = (problem: Problem): string => {
  switch (problem.kind) {
    case 'loop_silent':
      return LOOP_WORDS[problem.loop].sentence(LOOP_SILENT_AFTER_MS[problem.loop]);
    case 'signals_stuck':
      return `איתותים שהגיעו לפני יותר מ-${minutes(SIGNAL_STUCK_AFTER_MS)} דקות עדיין לא טופלו: ${String(problem.count)}`;
    case 'mails_given_up':
      return `ביממה האחרונה האתר ויתר על מיילים ולא שלח אותם: ${String(problem.count)}`;
    case 'market_down':
      return `הבורסה ${EXCHANGE_NAMES[problem.exchange]} (${NETWORK_NAMES[problem.network]}) לא עונה יותר מ-${minutes(MARKET_DOWN_AFTER_MS)} דקות.`;
    case 'admin_looks_heavy':
      // The words the user approved on 2026-12-10 with the plan of `feature/admin-look-limits`. The count is the busiest account's; no name.
      return `בשעה האחרונה חשבון מנהל אחד צפה בנתוני אנשים וביומן האבטחה ${String(problem.count)} פעמים, יותר מ-${String(HEAVY_LOOKS_PER_HOUR)} הפעמים שהאתר מצפה להן.`;
  }
};

/**
 * A security alarm is not a fault of the site: the mail says so in its subject and its lines (the words approved with the plan of
 * `feature/admin-look-limits`, 2026-12-10), and carries no Or, since the character never stands next to the operator's data.
 */
export const isSecurityAlarm = (problem: Problem): boolean => problem.kind === 'admin_looks_heavy';

/** The subject of the mail that a problem began. */
export const startedSubjectOf = (problem: Problem): string =>
  `${isSecurityAlarm(problem) ? 'התראת אבטחה' : 'תקלה באתר'}: ${titleOf(problem)}`;

/** The subject of the mail that it ended. */
export const endedSubjectOf = (problem: Problem): string =>
  `${isSecurityAlarm(problem) ? 'ההתראה נגמרה' : 'התקלה נגמרה'}: ${titleOf(problem)}`;

/** The quieter line after the mail of the start: what to do about an alarm, and that a mail will say when a fault is over. */
export const startedAfterOf = (problem: Problem): string =>
  isSecurityAlarm(problem)
    ? 'אם הצפיות האלה לא שלך, כדאי להחליף סיסמה ולסיים את כל החיבורים בעמוד החשבון. ביומן האבטחה רואים איזה חשבון צפה ובמה.'
    : 'מייל נוסף יישלח כשהתקלה תיגמר.';

/** The sentence of the mail that it ended (also its preheader). */
export const endedSentenceOf = (problem: Problem): string =>
  isSecurityAlarm(problem) ? 'מספר הצפיות בשעה האחרונה חזר לרגיל.' : 'המצב חזר לתקינות.';

/** The quieter line after the mail of the end; an alarm has none, and the line about orders is for faults only. */
export const endedAfterOf = (problem: Problem): string | null =>
  isSecurityAlarm(problem) ? null : 'אם התקלה נגעה בפקודות, כדאי לבדוק בבורסה מה קרה בזמן הזה.';
