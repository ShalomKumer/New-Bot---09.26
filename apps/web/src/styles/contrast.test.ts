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

/** Every `--color-*: #hex` declaration in the `{ ... }` block opened by `selector`. */
const readTokens = (selector: RegExp): Theme => {
  const start = css.search(selector);
  if (start === -1) throw new Error(`no block matches ${String(selector)}`);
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
// WCAG 1.4.11: the boundary of a control that its label alone does not identify.
const NON_TEXT = 3;

// The palette is locked (docs/design.md); this pins the text/background pairs the components
// actually use, so a token tweak or a new pairing cannot quietly drop below WCAG AA.
describe.each([
  ['light', readTokens(/^@theme\s*\{/m)],
  ['dark', readTokens(/^\.dark\s*\{/m)],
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
    // Primary button: the label is `text-surface` on `bg-accent`, and on its hover and pressed fills.
    ['surface', 'accent'],
    ['surface', 'accent-hover'],
    ['surface', 'accent-active'],
    // Google sign-in button: the label is `text-on-google` on `bg-google`.
    ['on-google', 'google'],
  ])('%s text on %s', (foreground, background) => {
    expect(contrast(token(foreground), token(background))).toBeGreaterThanOrEqual(AA);
  });

  // Pressing or hovering must not make the label harder to read than at rest: each fill is further
  // from the label than the one before it, so the pairs above cannot be met by a fill that is merely
  // "different enough".
  it('the primary button gains contrast from rest to hover to pressed', () => {
    const label = token('surface');
    const rest = contrast(label, token('accent'));
    const hover = contrast(label, token('accent-hover'));
    const pressed = contrast(label, token('accent-active'));

    expect(hover).toBeGreaterThan(rest);
    expect(pressed).toBeGreaterThan(hover);
  });

  // The secondary button is dimmed to 70% while pressed (`active:opacity-70`), on top of its hover fill:
  // both its ink label and that fill are blended toward the page it sits on (docs/design.md).
  it.each(['surface', 'surface-secondary'])(
    'the secondary button pressed (ink and hover fill at 70%%) on %s',
    (page) => {
      const label = tint(token('ink'), token(page), 0.7);
      const fill = tint(token('surface-secondary'), token(page), 0.7);
      expect(contrast(label, fill)).toBeGreaterThanOrEqual(AA);
    },
  );

  // A field is bordered by `line-strong` (not the quiet `line` of cards and separators) so that its
  // edge can be found. It sits on the page, and - in the replace-key form - on a secondary panel.
  // The Google button is white on both pages: its stroke is what marks its edge on a white page.
  it.each(['surface'])('the Google button stroke against %s', (background) => {
    expect(contrast(token('google-line'), token(background))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it.each(['surface', 'surface-secondary'])('the field border against %s', (background) => {
    expect(contrast(token('line-strong'), token(background))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it.each(['up', 'accent', 'down'])('ink text on the 10%% %s tint (badges and alerts)', (tone) => {
    const tinted = tint(token(tone), token('surface'), 0.1);
    expect(contrast(token('ink'), tinted)).toBeGreaterThanOrEqual(AA);
  });
});

describe('theme parsing', () => {
  it('reads two different palettes - a dark block that parsed as light would pass vacuously', () => {
    const light = readTokens(/^@theme\s*\{/m);
    const dark = readTokens(/^\.dark\s*\{/m);

    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
    expect(dark['surface']).not.toEqual(light['surface']);
    expect(dark['accent']).not.toEqual(light['accent']);
  });
});
