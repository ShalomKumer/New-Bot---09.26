const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The words of one unit: for one, for two (Hebrew has its own form), and the word after a count of three or more. */
interface UnitWords {
  readonly one: string;
  readonly two: string;
  readonly many: string;
}

/**
 * Written out here, not taken from `Intl.RelativeTimeFormat`: the words come from the ICU data of the runtime, and a
 * newer one changed them ("לפני דקה" became "לפני דקה (1)", two minutes lost its own form), so the same page would read
 * differently on two machines.
 */
const MINUTES: UnitWords = { one: 'לפני דקה', two: 'לפני שתי דקות', many: 'דקות' };
const HOURS: UnitWords = { one: 'לפני שעה', two: 'לפני שעתיים', many: 'שעות' };
const DAYS: UnitWords = { one: 'אתמול', two: 'שלשום', many: 'ימים' };

/** "לפני 5 דקות": the form for this count of one unit. */
const phrase = (count: number, words: UnitWords): string => {
  if (count === 1) return words.one;
  if (count === 2) return words.two;
  return `לפני ${String(count)} ${words.many}`;
};

/**
 * "How long ago" in words ("עכשיו", "לפני 5 דקות", "אתמול"), for a time in the past. The unit is the
 * largest that fits, rounded down: a person looking at a list of devices wants the order of magnitude, not
 * the second. A time in the future (a clock that is a little off) reads as "now".
 */
export const timeAgo = (iso: string, now: Date = new Date()): string => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const age = Math.max(0, now.getTime() - then);

  if (age < MINUTE_MS) return 'עכשיו';
  if (age < HOUR_MS) return phrase(Math.floor(age / MINUTE_MS), MINUTES);
  if (age < DAY_MS) return phrase(Math.floor(age / HOUR_MS), HOURS);
  return phrase(Math.floor(age / DAY_MS), DAYS);
};
