import { z } from 'zod';
import { botTimeframeSchema } from './bot.js';

/**
 * The list of time frames an operator offers when a strategy is made or changed (docs/design/trading.md, "The time frame: a select
 * with an editable list"). One list for the whole site, kept on the server and changed only by an operator with two-factor. It is the
 * select's offer and nothing more: a strategy's own `timeframe` stays a format check (`botTimeframeSchema`), so a value the operator
 * later removes from the list stays on the strategies that hold it.
 */

/** How long the list may be, and how many digits a value may start with (`999m`, not `1000m`). The API refuses more; the editor stops offering it. */
export const TIMEFRAME_LIMITS = { min: 1, max: 12, maxDigits: 3 } as const;

/** What the list holds until an operator saves one: the four ranges the design started with, longest first. */
export const DEFAULT_TIMEFRAMES: readonly string[] = ['1D', '4h', '1h', '30m'];

/** How many minutes one of each unit is. A month is counted as 30 days: it only has to put the values in order. */
const UNIT_MINUTES = { m: 1, h: 60, D: 24 * 60, W: 7 * 24 * 60, M: 30 * 24 * 60 } as const;

/**
 * Writes a value the way TradingView does: trimmed, with the unit of a day or a week in capitals (`4d` is `4D`, `1w` is `1W`).
 * A minute `m` and a month `M` stay as they are - the one letter that tells them apart.
 */
export const normalizeTimeframe = (value: string): string =>
  value.trim().replace(/[dw]$/, (unit) => unit.toUpperCase());

/** How long a time frame is, in minutes, or `null` for a text that is not one (a value written like `4h`, `1D`, `15m`). */
const minutesOf = (value: string): number | null => {
  const match = /^([1-9][0-9]*)(m|h|D|W|M)$/.exec(value);
  return match === null
    ? null
    : Number(match[1]) * UNIT_MINUTES[match[2] as keyof typeof UNIT_MINUTES];
};

/** How long a time frame is, in minutes. For a value that already passed `botTimeframeSchema` and `normalizeTimeframe`. */
export const timeframeMinutes = (value: string): number => {
  const minutes = minutesOf(value);
  if (minutes === null) throw new RangeError(`Not a time frame: ${value}`);
  return minutes;
};

/** The list longest first, by itself, so that nobody orders it. The same length keeps the alphabetical order, so the result never varies. */
export const sortTimeframesLongestFirst = (values: readonly string[]): string[] =>
  [...values].sort(
    (first, second) =>
      timeframeMinutes(second) - timeframeMinutes(first) || first.localeCompare(second),
  );

/** One value of the list: the operator's text, normalised, then the format of every time frame, then at most three digits. */
const timeframeItemSchema = z
  .string()
  .max(20)
  .transform(normalizeTimeframe)
  .pipe(
    botTimeframeSchema.refine((value) => value.length - 1 <= TIMEFRAME_LIMITS.maxDigits, {
      message: `at most ${TIMEFRAME_LIMITS.maxDigits} digits`,
    }),
  );

/**
 * The body that saves the list. Between one and twelve values; two that are the same length are refused whatever they are called
 * (`1h` and `60m`, `1D` and `24h`), so the select never offers the same range twice. What the schema gives back is sorted, longest first.
 */
export const saveTimeframesSchema = z
  .object({
    timeframes: z.array(timeframeItemSchema).min(TIMEFRAME_LIMITS.min).max(TIMEFRAME_LIMITS.max),
  })
  .strict()
  .superRefine((input, ctx) => {
    const seen = new Set<number>();
    input.timeframes.forEach((value, index) => {
      // A value that is not a time frame was refused on its own already; the rest of the list is still looked at.
      const minutes = minutesOf(value);
      if (minutes === null) return;
      if (seen.has(minutes)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['timeframes', index],
          message: 'this range is already in the list',
        });
      }
      seen.add(minutes);
    });
  })
  .transform((input) => ({ timeframes: sortTimeframesLongestFirst(input.timeframes) }));
export type SaveTimeframesInput = z.infer<typeof saveTimeframesSchema>;
