import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMEFRAMES,
  TIMEFRAME_LIMITS,
  normalizeTimeframe,
  saveTimeframesSchema,
  sortTimeframesLongestFirst,
  timeframeMinutes,
} from './timeframes.js';

const parse = (timeframes: unknown) => saveTimeframesSchema.safeParse({ timeframes });

describe('normalizeTimeframe', () => {
  it('writes a day and a week in capitals and leaves a minute and a month as they are', () => {
    expect(normalizeTimeframe('1d')).toBe('1D');
    expect(normalizeTimeframe('2w')).toBe('2W');
    expect(normalizeTimeframe('15m')).toBe('15m');
    expect(normalizeTimeframe('3M')).toBe('3M');
    expect(normalizeTimeframe('4h')).toBe('4h');
  });

  it('trims what was typed, and touches only the unit', () => {
    expect(normalizeTimeframe('  4d ')).toBe('4D');
    expect(normalizeTimeframe('d')).toBe('D');
  });
});

describe('timeframeMinutes', () => {
  it('counts the minutes of every unit', () => {
    expect(timeframeMinutes('30m')).toBe(30);
    expect(timeframeMinutes('4h')).toBe(240);
    expect(timeframeMinutes('1D')).toBe(1440);
    expect(timeframeMinutes('1W')).toBe(10080);
    expect(timeframeMinutes('1M')).toBe(43200);
  });

  it('refuses a text that is not a time frame', () => {
    expect(() => timeframeMinutes('four hours')).toThrow(RangeError);
    expect(() => timeframeMinutes('0h')).toThrow(RangeError);
  });
});

describe('sortTimeframesLongestFirst', () => {
  it('puts the longest first, whatever the unit', () => {
    expect(sortTimeframesLongestFirst(['30m', '1D', '1h', '1M', '4h', '1W'])).toEqual([
      '1M',
      '1W',
      '1D',
      '4h',
      '1h',
      '30m',
    ]);
  });

  it('gives the same order for the same length every time, and does not change what it was given', () => {
    const given = ['24h', '1D', '60m', '1h'];
    expect(sortTimeframesLongestFirst(given)).toEqual(['1D', '24h', '1h', '60m']);
    expect(given).toEqual(['24h', '1D', '60m', '1h']);
  });
});

describe('the defaults', () => {
  it('are a list the schema itself accepts, longest first, inside the limits', () => {
    const parsed = saveTimeframesSchema.parse({ timeframes: DEFAULT_TIMEFRAMES });

    expect(parsed.timeframes).toEqual(DEFAULT_TIMEFRAMES);
    expect(DEFAULT_TIMEFRAMES.length).toBeGreaterThanOrEqual(TIMEFRAME_LIMITS.min);
    expect(DEFAULT_TIMEFRAMES.length).toBeLessThanOrEqual(TIMEFRAME_LIMITS.max);
  });
});

describe('saveTimeframesSchema', () => {
  it('sorts the list longest first by itself', () => {
    const parsed = saveTimeframesSchema.parse({ timeframes: ['30m', '1D', '4h'] });

    expect(parsed.timeframes).toEqual(['1D', '4h', '30m']);
  });

  it('writes a day and a week in capitals, so an operator may type them as they like', () => {
    const parsed = saveTimeframesSchema.parse({ timeframes: ['1d', '2w', '15m'] });

    expect(parsed.timeframes).toEqual(['2W', '1D', '15m']);
  });

  it('accepts one value and twelve, and refuses none and thirteen', () => {
    expect(parse(['1D']).success).toBe(true);
    const twelve = ['1m', '2m', '3m', '5m', '10m', '15m', '30m', '1h', '2h', '4h', '1D', '1W'];
    expect(parse(twelve).success).toBe(true);
    expect(parse([]).success).toBe(false);
    expect(parse([...twelve, '1M']).success).toBe(false);
  });

  it('refuses a value that is not in the format of a time frame', () => {
    for (const bad of ['', 'h', '4', '4H', '0h', '04h', '1.5h', '4 h', '4hours', '-1h', '1y']) {
      expect(parse([bad]).success, bad).toBe(false);
    }
  });

  it('takes up to three digits and no more', () => {
    expect(parse(['999m']).success).toBe(true);
    expect(parse(['1000m']).success).toBe(false);
  });

  it('refuses the same value twice, however it is written', () => {
    const result = parse(['1h', '1D', '1d']);

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues).toHaveLength(1);
    expect(result.error.issues[0]?.path).toEqual(['timeframes', 2]);
  });

  it('says what is wrong with each value in one answer: a bad format and a repeat together', () => {
    const result = parse(['x', '1h', '60m']);

    expect(result.success).toBe(false);
    if (result.success) return;
    // A bad value may fail more than one rule (its length and its format); what matters is which values are named.
    const named = new Set(result.error.issues.map((issue) => issue.path.join('.')));
    expect([...named]).toEqual(['timeframes.0', 'timeframes.2']);
  });

  it('refuses two values of the same length that are called differently', () => {
    expect(parse(['1h', '60m']).success).toBe(false);
    expect(parse(['1D', '24h']).success).toBe(false);
    expect(parse(['1W', '7D']).success).toBe(false);
  });

  it('refuses a field it does not know, and a value that is not a text', () => {
    expect(saveTimeframesSchema.safeParse({ timeframes: ['1D'], extra: 1 }).success).toBe(false);
    expect(saveTimeframesSchema.safeParse({}).success).toBe(false);
    expect(parse([1]).success).toBe(false);
    expect(parse([null]).success).toBe(false);
    expect(parse('1D').success).toBe(false);
    expect(parse(['x'.repeat(5000)]).success).toBe(false);
  });
});
