const formatter = new Intl.RelativeTimeFormat('he', { numeric: 'auto' });

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * "How long ago" in words ("עכשיו", "לפני 5 דקות", "לפני יומיים"), for a time in the past. The unit is the
 * largest that fits, rounded down: a person looking at a list of devices wants the order of magnitude, not
 * the second. A time in the future (a clock that is a little off) reads as "now".
 */
export const timeAgo = (iso: string, now: Date = new Date()): string => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const age = Math.max(0, now.getTime() - then);

  if (age < MINUTE_MS) return 'עכשיו';
  if (age < HOUR_MS) return formatter.format(-Math.floor(age / MINUTE_MS), 'minute');
  if (age < DAY_MS) return formatter.format(-Math.floor(age / HOUR_MS), 'hour');
  return formatter.format(-Math.floor(age / DAY_MS), 'day');
};
