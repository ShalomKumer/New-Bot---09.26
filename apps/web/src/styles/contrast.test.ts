/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, readTokens as readTokensOf, tint, type Rgb } from '../test/colors.js';

// Read from disk: with `css: false` in the vitest config a `?raw` CSS import comes back empty.
const css = readFileSync(join(__dirname, 'globals.css'), 'utf-8');

/** Every `--color-*: #hex` declaration in the `{ ... }` block of `globals.css` opened by `selector`. */
const readTokens = (selector: RegExp) => readTokensOf(css, selector);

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
