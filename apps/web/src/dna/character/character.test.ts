/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, readTokens, type Theme } from '../../test/colors.js';

// Read from disk: with `css: false` in the vitest config a `?raw` CSS import comes back empty.
const motion = readFileSync(join(__dirname, 'character.css'), 'utf-8');
const tokens = readFileSync(join(__dirname, '..', 'tokens.css'), 'utf-8');

/** Every `animation:` declaration of the file, whole (they run over several lines when there are two). */
const animations = [...motion.matchAll(/animation:\s*([^;]+);/g)].map((match) =>
  (match[1] as string).replace(/\s+/g, ' ').trim(),
);

describe('Or’s motion is finite (WCAG 2.2.2; the user, 2026-11-15)', () => {
  it('has some animations to check', () => {
    expect(animations.length).toBeGreaterThanOrEqual(6);
  });

  it('never loops: no animation is infinite', () => {
    expect(motion).not.toMatch(/infinite/);
  });

  it('settles within five seconds of the page arriving: the sway, then the last blink, are over by then', () => {
    const swayLength = parseFloat(/--sway:\s*([\d.]+)s/.exec(tokens)?.[1] ?? 'NaN');
    const swings = Number(/or-sway var\(--sway\) var\(--ease-calm\) (\d+) both/.exec(motion)?.[1]);
    const blinks = [
      ...motion.matchAll(/or-blink (\d+)ms var\(--ease-calm\) ([\d.]+)s 1 both/g),
    ].map((match) => Number(match[1]) / 1000 + Number(match[2]));

    expect(swayLength * swings).toBeLessThanOrEqual(5);
    expect(blinks).toHaveLength(2);
    expect(Math.max(...blinks)).toBeLessThanOrEqual(5);
  });

  it('plays what a change asks for a fixed number of times: one, or two hops for a cheer', () => {
    const counts = animations.map(
      (declaration) => /\s(\d+) (?:both|forwards)$/.exec(declaration)?.[1],
    );

    expect(counts.every((count) => count !== undefined)).toBe(true);
    expect(Math.max(...counts.map(Number))).toBeLessThanOrEqual(2);
  });
});

describe('the motion of the system pages (docs/design/system-pages.md, rule 7)', () => {
  it('looks around once: the sweep runs one time and ends where it began', () => {
    expect(animations).toContain('or-look-around 1800ms var(--ease-calm) 1 both');
    expect(/@keyframes or-look-around \{\s*0%,\s*100% \{\s*translate: 0 0;/.test(motion)).toBe(
      true,
    );
  });

  it('brings the three dots of a thought in one after the other, once, and they stay', () => {
    expect(animations).toContain('or-thought-in var(--dur-slow) var(--ease-calm) 1 both');
    expect(/@keyframes or-thought-in \{[\s\S]*?to \{\s*opacity: 1;/.test(motion)).toBe(true);
    expect(motion).toMatch(/\.or-thought circle:nth-child\(3\) \{\s*animation-delay: 520ms;/);
  });

  it('is over, the last dot included, within five seconds of the page arriving', () => {
    const delay = Number(/nth-child\(3\) \{\s*animation-delay: (\d+)ms/.exec(motion)?.[1]);

    expect(delay / 1000 + 0.42).toBeLessThanOrEqual(5);
  });
});

describe('Or’s motion under reduced motion', () => {
  it('ends every animation on its resting frame, so that with the motion cut to nothing only the face is left', () => {
    // A fill mode that holds the last frame, and that frame is the rest: the sparks end invisible, a blink and a sway end at 1 and 0.
    for (const declaration of animations) expect(declaration).toMatch(/ (?:both|forwards)(?:,|$)/);
    expect(/@keyframes or-spark \{[\s\S]*?100% \{\s*opacity: 0;/.test(motion)).toBe(true);
    expect(/@keyframes or-blink \{\s*0%,\s*100% \{\s*scale: 1 1;/.test(motion)).toBe(true);
    expect(/@keyframes or-sway \{\s*0%,\s*100% \{\s*rotate: 0deg;/.test(motion)).toBe(true);
  });

  it('is under the scope of the DNA, where tokens.css stops every animation and transition for those who ask', () => {
    const rules = motion.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...rules.matchAll(/^([^@\s}][^{]*)\{/gm)].flatMap((match) =>
      (match[1] as string).split(',').map((selector) => selector.trim()),
    );

    expect(selectors.length).toBeGreaterThan(5);
    for (const selector of selectors) expect(selector).toMatch(/^\[data-look='dna'\]/);
    expect(tokens).toMatch(/prefers-reduced-motion: reduce/);
  });
});

describe('what the file is made of', () => {
  it('uses the tokens of motion and no colour of its own', () => {
    expect(motion).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    expect(motion).toMatch(/var\(--ease-spring\)/);
    expect(motion).toMatch(/var\(--dur-slow\)/);
  });
});

describe('Or’s colours (docs/design.md, "Colours": the character)', () => {
  const light: Theme = readTokens(tokens, /^@theme\s*\{/m);
  const dark: Theme = readTokens(tokens, /^\.dark\s*\{/m);
  const scopeLight: Theme = readTokens(tokens, /^\[data-look='dna'\]\s*\{/m);
  const scopeDark: Theme = readTokens(tokens, /^\.dark \[data-look='dna'\]/m);
  const colour = (theme: Theme, scope: Theme, name: string) => ({ ...theme, ...scope })[name]!;
  const AA = 4.5;
  const NON_TEXT = 3;

  it('keeps the large pose’s colours the same in both themes, because it sits on white', () => {
    for (const name of ['or-fill', 'or-shadow', 'fixed-ink', 'paper']) {
      expect(dark[name]).toEqual(light[name]);
    }
  });

  it('gives the small mark the theme’s own colours: the fill and the shadow change', () => {
    expect(dark['or-mark-fill']).not.toEqual(light['or-mark-fill']);
    expect(dark['or-mark-shadow']).not.toEqual(light['or-mark-shadow']);
  });

  it('reads the face on the body at 4.5:1 in the large pose, and in the mark in both themes', () => {
    expect(contrast(light['fixed-ink']!, light['or-fill']!)).toBeGreaterThanOrEqual(AA);
    expect(contrast(light['fixed-ink']!, light['or-mark-fill']!)).toBeGreaterThanOrEqual(AA);
    expect(contrast(dark['fixed-ink']!, dark['or-mark-fill']!)).toBeGreaterThanOrEqual(AA);
  });

  it('keeps the outline of the large pose at 4.5:1 on its white blob', () => {
    expect(contrast(light['fixed-ink']!, light['paper']!)).toBeGreaterThanOrEqual(AA);
  });

  it('keeps the outline of the mark at 3:1 on the grounds it meets, in both themes', () => {
    for (const [theme, scope] of [
      [light, scopeLight],
      [dark, scopeDark],
    ] as const) {
      const ink = colour(theme, scope, 'ink');
      expect(contrast(ink, colour(theme, scope, 'bg'))).toBeGreaterThanOrEqual(NON_TEXT);
      expect(contrast(ink, colour(theme, scope, 'surface'))).toBeGreaterThanOrEqual(NON_TEXT);
    }
  });
});
