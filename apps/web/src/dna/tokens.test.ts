/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, readTokens, type Theme } from '../test/colors.js';

// Read from disk: with `css: false` in the vitest config a `?raw` CSS import comes back empty.
const dna = readFileSync(join(__dirname, 'tokens.css'), 'utf-8');

const THEME = /^@theme\s*\{/m;
const ROOT = /^:root\s*\{/m;
const DARK = /^\.dark\s*\{/m;

/** The text between the braces of the block that `selector` opens (these files have no nested braces except the media query). */
const block = (css: string, selector: RegExp): string => {
  const start = css.search(selector);
  if (start === -1) throw new Error(`no block matches ${String(selector)}`);
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
};

/** One custom property of a block, as written. */
const property = (css: string, selector: RegExp, name: string): string => {
  const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block(css, selector));
  if (match === null) throw new Error(`${name} is not in the block ${String(selector)}`);
  return (match[1] as string).trim();
};

/** A `rem` or `px` length in pixels (a rem is 16). */
const px = (length: string): number =>
  length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length);

const light: Theme = readTokens(dna, THEME);
const dark: Theme = readTokens(dna, DARK);

const AA = 4.5;
// WCAG 1.4.11: the edge of a control that its label alone does not identify.
const NON_TEXT = 3;

describe('the DNA tokens (docs/design.md, "Colours")', () => {
  it('has the same names in both themes', () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  // Decided 2026-11-22 (docs/design/home.md): in dark a white sticker was the brightest block of the visitor's page and out-shone the
  // button and the risk note; Or's arch stays white, because the large pose is drawn for white.
  it('gives the stickers the white of light and a softer paper in dark, and leaves the arch white in both', () => {
    expect(light['sticker-paper']).toEqual(light['paper']);
    expect(dark['paper']).toEqual(light['paper']);
    expect(dark['sticker-paper']).not.toEqual(dark['paper']);
    expect(dark['sticker-paper']).toEqual([0xd6, 0xdb, 0xcf]);
  });

  it('reads two different palettes - a dark block that parsed as light would pass every test below vacuously', () => {
    expect(dark['bg']).not.toEqual(light['bg']);
    expect(dark['surface']).not.toEqual(light['surface']);
    expect(dark['cta']).not.toEqual(light['cta']);
  });

  // Six names (surface, ink, line, line-strong, up, down) were scoped to one element while the old look lived (ADR-1); when the scope went
  // they moved into `@theme` and `.dark` with the values they had, and a test pins them, so that the move changed no colour.
  it('has the six colours that were scoped, in the values they were approved with', () => {
    const hex = (rgb: readonly number[] | undefined) =>
      `#${(rgb ?? []).map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
    const approved = {
      surface: ['#ffffff', '#1b241e'],
      ink: ['#16271d', '#ecefe8'],
      line: ['#dce0d3', '#2c3830'],
      'line-strong': ['#7b8579', '#74827a'],
      up: ['#17804a', '#5ecf8e'],
      down: ['#c2392e', '#ff7d70'],
    } as const;

    for (const [name, [lightHex, darkHex]] of Object.entries(approved)) {
      expect(hex(light[name]), `${name} (light)`).toBe(lightHex);
      expect(hex(dark[name]), `${name} (dark)`).toBe(darkHex);
    }
  });

  // `.dark` and `:root` are the same element with the same weight, and the shadows of the dark theme are `.dark`'s: if it came first,
  // the root's would win and a dark page would keep its light shadows.
  it('puts the dark theme after the root, so that its shadows win', () => {
    expect(dna.search(DARK)).toBeGreaterThan(dna.search(ROOT));
    expect(property(dna, DARK, '--sh-strong')).not.toBe(property(dna, ROOT, '--sh-strong'));
  });
});

// The pairs the DNA's measurement forced (docs/design.md), in both themes. The documented ratio is the floor (less 0.1 for
// the rounding the document does), so a tweak of a colour that makes a pair worse than it was measured fails here.
type Pair = readonly [foreground: string, background: string, minimum: number];

const textPairs: readonly Pair[] = [
  ['ink', 'bg', AA],
  ['ink', 'surface', AA],
  ['ink', 'surface-2', AA],
  ['muted', 'bg', AA],
  ['muted', 'surface', AA],
  ['muted', 'surface-2', AA],
  ['link', 'surface', AA],
  ['link', 'bg', AA],
  ['brand', 'surface', AA],
  ['brand', 'bg', AA],
  // The primary button: the label on its fill.
  ['on-cta', 'cta', AA],
  // The tick of a checkbox and a switch, on the brand fill.
  ['on-brand', 'brand', AA],
  // The red button: the label on its fill, its hover and its pressed fill; and the small red words on a card.
  ['on-danger', 'danger', AA],
  ['on-danger', 'danger-hover', AA],
  ['on-danger', 'danger-press', AA],
  ['danger-text', 'surface', AA],
  // Text on a sticker's or a tape's fill is the fixed dark ink, in both themes. Measured: 11.1 and 9.4 on butter (light, dark),
  // 9.9 and 7.3 on sky. docs/design.md said "9.4:1 and above on both"; that is true of butter, not of sky in dark.
  ['fixed-ink', 'butter', 9.3],
  ['fixed-ink', 'sky', 7.2],
  // The white of Or's arch is the same in both themes, so what is drawn on it is the fixed ink too.
  ['fixed-ink', 'paper', AA],
  // The paper of a sticker: white in light, a softer grey-green in dark (measured 15.65 and 11.10). What is written on it is the fixed ink.
  ['fixed-ink', 'sticker-paper', 11],
  // Gains and losses sit on a card.
  ['up', 'surface', AA],
  ['down', 'surface', AA],
];

const edgePairs: readonly Pair[] = [
  // The border of a field, on the page, on a card and on a hover fill.
  ['line-strong', 'bg', NON_TEXT],
  ['line-strong', 'surface', NON_TEXT],
  ['line-strong', 'surface-2', NON_TEXT],
  // The focus ring, and the switch and the checked box.
  ['ink', 'bg', NON_TEXT],
  ['ink', 'surface', NON_TEXT],
  ['brand', 'surface', NON_TEXT],
];

// Documented in docs/design.md: each is a floor for that theme.
const documented: Readonly<Record<'light' | 'dark', readonly Pair[]>> = {
  light: [
    ['ink', 'bg', 13.7 - 0.1],
    ['muted', 'bg', 5.7 - 0.1],
    ['line-strong', 'bg', 3.4 - 0.1],
    ['line-strong', 'surface', 3.8 - 0.1],
    ['link', 'surface', 6.5 - 0.1],
    ['on-cta', 'cta', 5.1 - 0.1],
    ['cta-press', 'bg', 4.6 - 0.1],
    ['up', 'surface', 4.97 - 0.1],
    ['on-danger', 'danger', 6.54 - 0.1],
    ['on-danger', 'danger-hover', 8.03 - 0.1],
    ['on-danger', 'danger-press', 10.31 - 0.1],
    ['danger-text', 'surface', 6.54 - 0.1],
  ],
  dark: [
    ['ink', 'bg', 15.3 - 0.1],
    ['muted', 'bg', 8.2 - 0.1],
    ['line-strong', 'bg', 4.4 - 0.1],
    ['link', 'surface', 9.1 - 0.1],
    ['on-cta', 'cta', 7.9 - 0.1],
    ['on-danger', 'danger', 4.98 - 0.1],
    ['on-danger', 'danger-hover', 6.08 - 0.1],
    ['on-danger', 'danger-press', 8.19 - 0.1],
    ['danger-text', 'surface', 7.22 - 0.1],
    // In dark the gain colour passes on the page as well (in light it is on a card only, 4.35:1 on the page).
    ['up', 'bg', AA],
  ],
};

describe.each([
  ['light', light],
  ['dark', dark],
] as const)('the DNA %s theme contrast (iron rule A1)', (name, theme) => {
  const token = (key: string) => {
    const value = theme[key];
    if (value === undefined) throw new Error(`missing token ${key}`);
    return value;
  };

  it.each([...textPairs, ...documented[name]])('%s on %s is at least %d:1', (fg, bg, minimum) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(minimum);
  });

  it.each(edgePairs)('the edge %s against %s is at least %d:1', (fg, bg, minimum) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(minimum);
  });

  // A pressed button gains contrast over a hovered one, over the one at rest: the label only gets easier to read.
  it('the red button gains contrast from rest to hover to pressed', () => {
    const label = token('on-danger');
    const rest = contrast(label, token('danger'));
    const hover = contrast(label, token('danger-hover'));
    const pressed = contrast(label, token('danger-press'));

    expect(hover).toBeGreaterThan(rest);
    expect(pressed).toBeGreaterThan(hover);
  });
});

describe('the rest of the approved values (docs/design/auth.md, "Round 2")', () => {
  const theme = /^@theme\s*\{/m;

  it('has the type scale of option A', () => {
    const sizes = [
      'display',
      'title',
      'section',
      'lead',
      'body',
      'label',
      'small',
      'caption',
      'field',
    ].map((key) => px(property(dna, theme, `--text-${key}`)));

    expect(sizes.map((size) => Math.round(size * 10) / 10)).toEqual([
      31.1, 25.9, 21.6, 18, 15, 14, 13.5, 12.5, 16,
    ]);
  });

  // The opening of the visitor's home page (docs/design/home.md, "The opening of 2026-12-10"): two sizes the owner approved, one for a
  // narrow screen and one from 720 px, never a `clamp()` that would make sizes in between that nobody saw. Only the home page's
  // heading uses them: every other heading stays on the scale above.
  it('has the two sizes of the home page’s big heading, set apart from the scale', () => {
    const [wide, narrow] = ['hero', 'hero-sm'].map((key) =>
      px(property(dna, theme, `--text-${key}`)),
    );

    expect([wide, narrow]).toEqual([88, 46]);
    expect(property(dna, theme, '--text-hero--line-height')).toBe('1.04');
    expect(property(dna, theme, '--text-hero-sm--line-height')).toBe('1.08');
    expect(dna).not.toMatch(/--text-hero[^;]*clamp\(/);
  });

  it('has the corner radii of option A', () => {
    const radii = ['field', 'card', 'sticker', 'dialog', 'alert', 'check'].map((key) =>
      px(property(dna, theme, `--radius-${key}`)),
    );

    expect(radii).toEqual([8, 14, 12, 18, 10, 5]);
  });

  it('has the spacing of option B', () => {
    const steps = ['card', 'stack', 'field', 'label', 'section'].map((key) =>
      px(property(dna, ROOT, `--sp-${key}`)),
    );

    expect(steps).toEqual([28, 18, 18, 6, 40]);
    expect(px(property(dna, ROOT, '--h-control'))).toBe(50);
    // A button is 2 px taller than a field.
    expect(px(property(dna, ROOT, '--h-button'))).toBe(52);
  });

  it('has the motion of option C, and a calm curve that does not overshoot', () => {
    expect(['fast', 'base', 'slow'].map((key) => property(dna, ROOT, `--dur-${key}`))).toEqual([
      '160ms',
      '260ms',
      '420ms',
    ]);
    expect(property(dna, ROOT, '--sway')).toBe('1.3s');

    // A curve overshoots when one of its two control points is above 1 on the vertical axis: the spring's is, the calm one's is not.
    const peak = (curve: string) => {
      const points = (curve.match(/cubic-bezier\(([^)]*)\)/)?.[1] ?? '').split(',').map(parseFloat);
      return Math.max(points[1] ?? NaN, points[3] ?? NaN);
    };
    expect(peak(property(dna, theme, '--ease-spring'))).toBeGreaterThan(1);
    expect(peak(property(dna, theme, '--ease-calm'))).toBeLessThanOrEqual(1);
  });

  it('keeps the focus ring at 2.5 px, offset by 3 px, on every element', () => {
    const ring = block(dna, /^\s*:focus-visible\s*\{/m);

    expect(ring).toMatch(/outline:\s*2\.5px solid var\(--color-ink\)/);
    expect(ring).toMatch(/outline-offset:\s*3px/);
  });

  // Tailwind's utilities are in a layer above `base`. A rule outside every layer beats them all: a field's own
  // `focus-visible:outline-offset-2` could never win, and a page root given a `bg-surface` would lose to the body's background.
  it('puts what the page sets for everything in it in the base layer, so a utility can still say otherwise', () => {
    const start = dna.indexOf('@layer base {');
    expect(start).toBeGreaterThan(-1);
    let depth = 0;
    let end = start;
    for (let i = dna.indexOf('{', start); i < dna.length; i++) {
      if (dna[i] === '{') depth++;
      if (dna[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    const layered = dna.slice(start, end);
    const outside = dna.slice(0, start) + dna.slice(end);

    for (const declaration of [
      'background-color: var(--color-bg)',
      'font-family: var(--font-dna)',
      'outline: 2.5px solid',
    ]) {
      expect(layered).toContain(declaration);
      expect(outside).not.toContain(declaration);
    }
  });

  // A rem is the size of <html>: 15 px there would shrink every length of the app by a sixteenth, and the 16 px of a field - the size
  // that keeps a phone from zooming in on it - to 15. The text's size is the body's.
  it('sets the 15 px of the text on the body and never on <html>', () => {
    expect(block(dna, /^\s*body\s*\{/m)).toMatch(/font-size:\s*var\(--text-body\)/);
    expect(dna).not.toMatch(/^\s*html\s*\{/m);
    expect(readFileSync(join(__dirname, '..', 'styles', 'globals.css'), 'utf-8')).not.toMatch(
      /html\s*\{[^}]*font-size/,
    );
    expect(px(property(dna, THEME, '--text-field'))).toBe(16);
  });
});

describe('the browser’s own controls', () => {
  // The theme is a class on <html>, not the operating system's setting: without `color-scheme` a select's list and the scrollbars of
  // a dark page would follow the system and come out light.
  it('are told which scheme the page is in, in both themes', () => {
    expect(block(dna, ROOT)).toMatch(/color-scheme:\s*light;/);
    expect(block(dna, DARK)).toMatch(/color-scheme:\s*dark;/);
  });
});

describe('the motion of a pressed thing', () => {
  it('moves with the spring and changes its colours with the calm curve, from the tokens', () => {
    const utility = block(dna, /^@utility press-motion\s*\{/m);

    expect(utility).toMatch(/translate var\(--dur-base\) var\(--ease-spring\)/);
    expect(utility).toMatch(/box-shadow var\(--dur-base\) var\(--ease-spring\)/);
    expect(utility).toMatch(/background-color var\(--dur-fast\) var\(--ease-calm\)/);
  });
});

describe('reduced motion (docs/design.md, "Motion")', () => {
  it('stops every animation and transition of the page', () => {
    const start = dna.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(start).toBeGreaterThan(-1);
    const media = dna.slice(start, dna.indexOf('\n}\n', start));
    const selectors = media
      .slice(media.indexOf('{') + 1, media.lastIndexOf('{'))
      .split(',')
      .map((selector) => selector.trim());

    expect(selectors).toEqual(['*', '*::before', '*::after']);
    expect(media).toMatch(/animation-duration:\s*0\.001ms !important/);
    expect(media).toMatch(/animation-iteration-count:\s*1 !important/);
    expect(media).toMatch(/transition:\s*none !important/);
  });
});
