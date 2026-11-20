import {
  TIMEFRAME_LIMITS,
  botTimeframeSchema,
  normalizeTimeframe,
  sortTimeframesLongestFirst,
  timeframeMinutes,
} from '@app/shared';
import { DIGITS_ERROR, DUPLICATE_ERROR, EMPTY_ERROR, FORMAT_ERROR } from './timeframeContent.js';

/** What typing a new value into the editor comes to: the value as the list will hold it, or the words that say what is wrong. */
export type NewTimeframe =
  { readonly ok: true; readonly value: string } | { readonly ok: false; readonly error: string };

/** Whether two values are the same length of time (`1h` and `60m`), which the list does not offer twice. */
const sameLength = (first: string, second: string): boolean => {
  try {
    return timeframeMinutes(first) === timeframeMinutes(second);
  } catch {
    // Not a time frame at all: it is never "the same" as one that is.
    return false;
  }
};

/**
 * The checks of a value typed to be added, in the order a person fixes them: something typed, the format of TradingView, at most three
 * digits, and not a length the list already has. A day or a week typed in lower case is written in capitals. The API checks the same
 * rules again (`saveTimeframesSchema`) and its answer wins.
 */
export const checkNewTimeframe = (text: string, list: readonly string[]): NewTimeframe => {
  const typed = text.trim();
  if (typed === '') return { ok: false, error: EMPTY_ERROR };

  const value = normalizeTimeframe(typed);
  if (!botTimeframeSchema.safeParse(value).success) return { ok: false, error: FORMAT_ERROR };
  if (value.length - 1 > TIMEFRAME_LIMITS.maxDigits) return { ok: false, error: DIGITS_ERROR };
  if (list.some((existing) => sameLength(existing, value))) {
    return { ok: false, error: DUPLICATE_ERROR };
  }
  return { ok: true, value };
};

/** The list with a value added, longest first (so there is nothing for the person to order). */
export const withTimeframe = (list: readonly string[], value: string): string[] =>
  sortTimeframesLongestFirst([...list, value]);

/** The list without a value. */
export const withoutTimeframe = (list: readonly string[], value: string): string[] =>
  list.filter((existing) => existing !== value);

/** Whether the list has room for one more. */
export const canAddTimeframe = (list: readonly string[]): boolean =>
  list.length < TIMEFRAME_LIMITS.max;

/** Whether a value can leave: the list keeps at least one. */
export const canRemoveTimeframe = (list: readonly string[]): boolean =>
  list.length > TIMEFRAME_LIMITS.min;

/** Whether two lists hold the same values in the same order (a draft that was changed and changed back is not a change). */
export const sameList = (first: readonly string[], second: readonly string[]): boolean =>
  first.length === second.length && first.every((value, index) => value === second[index]);
