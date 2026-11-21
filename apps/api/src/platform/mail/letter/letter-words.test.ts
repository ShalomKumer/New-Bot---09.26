import { describe, expect, it } from 'vitest';
import { durationWords, greetingOf } from './letter-words.js';

describe('durationWords', () => {
  it.each([
    [60, 'שעה'],
    [24 * 60, '24 שעות'],
    [120, '2 שעות'],
    [7 * 24 * 60, '7 ימים'],
    [2 * 24 * 60, '2 ימים'],
    [15, '15 דקות'],
    [90, '90 דקות'],
  ])('%i minutes is "%s"', (minutes, words) => {
    expect(durationWords(minutes)).toBe(words);
  });
});

describe('greetingOf', () => {
  it('greets by name, or with "שלום," alone', () => {
    expect(greetingOf('דנה')).toBe('שלום דנה,');
    expect(greetingOf(null)).toBe('שלום,');
  });
});
