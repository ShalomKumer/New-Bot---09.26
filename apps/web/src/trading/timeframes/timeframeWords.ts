import { normalizeTimeframe } from '@app/shared';

/** How a unit is said: once, twice (where Hebrew has a word of its own) and many times. */
interface UnitForms {
  readonly one: string;
  readonly two?: string;
  readonly many: string;
}

const UNITS: Readonly<Record<string, UnitForms>> = {
  m: { one: 'דקה', many: 'דקות' },
  h: { one: 'שעה', two: 'שעתיים', many: 'שעות' },
  D: { one: 'יום', two: 'יומיים', many: 'ימים' },
  W: { one: 'שבוע', two: 'שבועיים', many: 'שבועות' },
  M: { one: 'חודש', two: 'חודשיים', many: 'חודשים' },
};

/**
 * The words of a time frame, made from its value ("4h" is "4 שעות", "1h" is "שעה", "1D" is "יום", "2W" is "שבועיים"): the list keeps
 * the value only, and the page says it in words next to it (docs/design/trading.md, round 4). A day or a week written in lower case
 * (an old strategy's "1d") is read as it is meant. What is not a time frame is given back as it came, never hidden.
 */
export const timeframeWords = (value: string): string => {
  const match = /^([1-9][0-9]*)(m|h|D|W|M)$/.exec(normalizeTimeframe(value));
  const forms = match === null ? undefined : UNITS[match[2] ?? ''];
  if (match === null || forms === undefined) return value;

  const count = Number(match[1]);
  if (count === 1) return forms.one;
  if (count === 2 && forms.two !== undefined) return forms.two;
  return `${count} ${forms.many}`;
};
