import { describe, expect, it } from 'vitest';
import { timeframeWords } from './timeframeWords.js';

describe('timeframeWords', () => {
  it('says the four ranges of the design in words', () => {
    expect(timeframeWords('1D')).toBe('יום');
    expect(timeframeWords('4h')).toBe('4 שעות');
    expect(timeframeWords('1h')).toBe('שעה');
    expect(timeframeWords('30m')).toBe('30 דקות');
  });

  it('says one, two and many of every unit the way Hebrew does', () => {
    expect(timeframeWords('1m')).toBe('דקה');
    expect(timeframeWords('2m')).toBe('2 דקות');
    expect(timeframeWords('2h')).toBe('שעתיים');
    expect(timeframeWords('2D')).toBe('יומיים');
    expect(timeframeWords('3D')).toBe('3 ימים');
    expect(timeframeWords('1W')).toBe('שבוע');
    expect(timeframeWords('2W')).toBe('שבועיים');
    expect(timeframeWords('12W')).toBe('12 שבועות');
    expect(timeframeWords('1M')).toBe('חודש');
    expect(timeframeWords('2M')).toBe('חודשיים');
    expect(timeframeWords('6M')).toBe('6 חודשים');
  });

  it('keeps a minute and a month apart, which only the case of the letter tells', () => {
    expect(timeframeWords('3m')).toBe('3 דקות');
    expect(timeframeWords('3M')).toBe('3 חודשים');
  });

  it('reads a day or a week written in lower case as it is meant', () => {
    expect(timeframeWords('1d')).toBe('יום');
    expect(timeframeWords('2w')).toBe('שבועיים');
  });

  it('gives back what is not a time frame as it came, and never hides it', () => {
    expect(timeframeWords('soon')).toBe('soon');
    expect(timeframeWords('')).toBe('');
    expect(timeframeWords('0h')).toBe('0h');
  });
});
