const FORMAT = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium', timeStyle: 'short' });
const DAY = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium' });

/** "12 באוק׳ 2026, 18:05" - the moment, in the viewer's time zone. Nothing for a value that is not a date. */
export const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : FORMAT.format(date);
};

/** The day only. */
export const formatDay = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DAY.format(date);
};

const DAY_FIELD = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * A date field's value (`2026-10-14`) as a real calendar day in the viewer's own time zone (its midnight), or
 * `null` for anything else - including a day that does not exist (`2026-02-30`), which `Date` would quietly
 * move, and year 0. The year is set after the date is made: `new Date(50, ...)` reads it as 1950.
 */
const localDayOf = (day: string): Date | null => {
  const match = DAY_FIELD.exec(day);
  if (match === null) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1) return null;
  const parsed = new Date(0);
  parsed.setFullYear(year, month - 1, date);
  parsed.setHours(0, 0, 0, 0);
  return parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === date
    ? parsed
    : null;
};

/** Is this the value of a date field that names a real day? */
export const isDayField = (day: string): boolean => localDayOf(day) !== null;

/**
 * The moment a local day begins, written the way the API reads it. With `afterDays: 1` it is the start of
 * the NEXT day: the end of a range, which the API leaves out, so a chosen last day is included whole.
 * `null` for a day that does not exist, or whose moment has no four-digit year in UTC (the API reads years
 * 0000 to 9999). Past 9999-12-31 there is no later moment to name, so no bound; which viewer gets none depends
 * on the zone: the day after 9999-12-31 begins in year 10000 (UTC) for a viewer west of UTC, but still in
 * 9999 for one east of it, whose midnight is a bound like any other.
 */
export const startOfDayIso = (day: string, afterDays = 0): string | null => {
  const start = localDayOf(day);
  if (start === null) return null;
  start.setDate(start.getDate() + afterDays);
  // Where a zone's clocks jump at midnight, the first moment of a day is 01:00, and moving a day on keeps
  // that 01:00: the end of a range would reach an hour into the next day.
  start.setHours(0, 0, 0, 0);
  const iso = start.toISOString();
  // A moment past the end of year 9999 (UTC) is written with a sign, which the API does not read.
  return /^\d{4}-/.test(iso) ? iso : null;
};
