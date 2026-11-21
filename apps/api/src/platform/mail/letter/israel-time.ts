import type { LetterTime } from './letter.types.js';

/**
 * The account has no stored time zone, so a mail says Israel time and labels it (`docs/design/emails.md`, "Buttons, time,
 * footer"). The formatter's own words ("בשעה") and any mark it may add are left out: the string is built from its parts.
 */
const FORMAT = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "2 בנובמבר 2026, 14:32" - a moment as Israel's clock showed it, in summer time or not. */
export const israelTime = (at: Date): string => {
  const parts = new Map(FORMAT.formatToParts(at).map((part) => [part.type, part.value]));
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.get(type) ?? '';
  return `${part('day')} ב${part('month')} ${part('year')}, ${part('hour')}:${part('minute')}`;
};

/** The label after every time a mail shows. */
export const ISRAEL_TIME_LABEL = '(שעון ישראל)';

/** A time line in words: "הקישור תקף עד ... (שעון ישראל)" or "<verb> ב-... (שעון ישראל)". */
export const timeLineOf = (time: LetterTime): string =>
  time.kind === 'until'
    ? `הקישור תקף עד ${israelTime(time.at)} ${ISRAEL_TIME_LABEL}`
    : `${time.verb} ב-${israelTime(time.at)} ${ISRAEL_TIME_LABEL}`;
