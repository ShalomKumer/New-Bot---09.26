import { describe, expect, it } from 'vitest';
import { PALETTE, type MailColours } from './email-palette.js';

/** WCAG's relative luminance of a `#RRGGBB` colour. */
const luminance = (hex: string): number => {
  const channel = (at: number): number => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};

/** WCAG's contrast ratio of two colours. */
const contrast = (a: string, b: string): number => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

/** Every pair of colours the letter puts one on the other, with the ratio it needs (iron rule A1). */
const PAIRS: readonly (readonly [string, keyof MailColours, keyof MailColours, number])[] = [
  ['the text on the sheet', 'ink', 'card', 4.5],
  ['the quieter lines on the sheet', 'muted', 'card', 4.5],
  ['the links and the site name on the sheet', 'link', 'card', 4.5],
  ["the note's text on its bar", 'ink', 'card2', 4.5],
  ["the orange button's label", 'onCta', 'cta', 4.5],
  ["the outline button's edge on the sheet", 'ink', 'card', 3],
  ['the green rule on the sheet', 'brand', 'card', 3],
];

describe('the colours of the letter', () => {
  for (const theme of ['light', 'dark'] as const) {
    it.each(PAIRS)(`${theme}: %s`, (_what, fore, back, needed) => {
      expect(contrast(PALETTE[theme][fore], PALETTE[theme][back])).toBeGreaterThanOrEqual(needed);
    });
  }

  it('are written as #RRGGBB, so a client that knows no other form reads them', () => {
    for (const colours of [PALETTE.light, PALETTE.dark]) {
      for (const value of Object.values(colours)) expect(value).toMatch(/^#[0-9A-F]{6}$/);
    }
  });
});
