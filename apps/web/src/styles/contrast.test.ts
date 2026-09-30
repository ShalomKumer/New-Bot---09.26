/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Read from disk: with `css: false` in the vitest config a `?raw` CSS import comes back empty.
const css = readFileSync(join(__dirname, 'globals.css'), 'utf-8');

type Rgb = readonly [number, number, number];
type Theme = Readonly<Record<string, Rgb>>;

const hexToRgb = (hex: string): Rgb => {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as unknown as Rgb;
};

/** Every `--color-*: #hex` declaration between the first `{` after `marker` and its `}`. */
const readTokens = (marker: string): Theme => {
  const start = css.indexOf(marker);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const tokens: Record<string, Rgb> = {};
  for (const match of body.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    tokens[match[1] as string] = hexToRgb(match[2] as string);
  }
  return tokens;
};

const luminance = ([r, g, b]: Rgb): number => {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const contrast = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** `foreground` at `alpha` over `background` - what `bg-up/10` paints on a page. */
const tint = (foreground: Rgb, background: Rgb, alpha: number): Rgb =>
  foreground.map((v, i) => v * alpha + (background[i] as number) * (1 - alpha)) as unknown as Rgb;

const AA = 4.5;

// The palette is locked (docs/design.md); this pins the text/background pairs the components
// actually use, so a token tweak or a new pairing cannot quietly drop below WCAG AA.
describe.each([
  ['light', readTokens('@theme')],
  ['dark', readTokens('.dark')],
] as const)('%s theme contrast', (_name, theme) => {
  const token = (name: string): Rgb => {
    const value = theme[name];
    if (value === undefined) throw new Error(`missing token ${name}`);
    return value;
  };

  it.each([
    ['ink', 'surface'],
    ['ink', 'surface-secondary'],
    ['ink-muted', 'surface'],
    ['ink-muted', 'surface-secondary'],
    ['accent', 'surface'],
    ['down', 'surface'],
    // Primary button: the label is `text-surface` on `bg-accent`.
    ['surface', 'accent'],
  ])('%s text on %s', (foreground, background) => {
    expect(contrast(token(foreground), token(background))).toBeGreaterThanOrEqual(AA);
  });

  it.each(['up', 'accent', 'down'])('ink text on the 10%% %s tint (badges and alerts)', (tone) => {
    const tinted = tint(token(tone), token('surface'), 0.1);
    expect(contrast(token('ink'), tinted)).toBeGreaterThanOrEqual(AA);
  });
});
