/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readTokens } from '../test/colors.js';
import { sourceFiles } from '../test/sourceFiles.js';

// The old look (the Apple-style palette, `components/`) was deleted in stage 4, branch 13. Its colour names paint nothing now - a
// `bg-accent` is a class that no style answers, and no error says so - so a name that came back by habit is found here, in the
// code and in the two token files (docs/design/foundations.md, ADR-1).

const sourceRoot = join(__dirname, '..');

/** The colour names the old look had and the DNA does not: the DNA's own are `brand`, `cta`, `link`, `muted` and the rest of `tokens.css`. */
const OLD_ONLY = [
  'surface-secondary',
  'ink-muted',
  'accent',
  'accent-hover',
  'accent-active',
  'google',
  'on-google',
  'google-line',
];

const UTILITIES =
  'bg|text|border(?:-[xytrblse])?|outline|ring|fill|stroke|divide|decoration|placeholder|caret|accent|shadow|from|via|to';

/** The utilities in `text` that paint with one of `names` (`bg-accent`, `hover:text-ink-muted/80`), as written. */
const usesOf = (text: string, names: readonly string[]): string[] => {
  const alternatives = [...names].sort((a, b) => b.length - a.length).join('|');
  const utility = new RegExp(
    `(?<![\\w-])(?:${UTILITIES})-(?:${alternatives})(?:/[\\w.%[\\]]+)?(?![\\w-])`,
    'g',
  );
  return text.match(utility) ?? [];
};

describe('the old look stays deleted (stage 4, branch 13)', () => {
  it('has no colour token of the old look, and none outside the tokens of the DNA', () => {
    const tokens = readFileSync(join(__dirname, 'tokens.css'), 'utf-8');
    for (const block of [/^@theme\s*\{/m, /^\.dark\s*\{/m]) {
      const declared = Object.keys(readTokens(tokens, block));
      expect(
        declared.filter((name) => OLD_ONLY.includes(name)),
        String(block),
      ).toEqual([]);
    }

    // `globals.css` holds no palette of its own any more: every colour is in `dna/tokens.css`, in both themes.
    expect(readFileSync(join(sourceRoot, 'styles', 'globals.css'), 'utf-8')).not.toContain(
      '--color-',
    );
  });

  it('has no file that reads a variable of the old look', () => {
    const variable = new RegExp(String.raw`var\(--color-(?:${OLD_ONLY.join('|')})\)`);
    const files = [
      ...sourceFiles(sourceRoot),
      ...['tokens.css', 'fonts.css', 'character/character.css', 'document/document.css'].map(
        (name) => join(__dirname, name),
      ),
      join(sourceRoot, 'styles', 'globals.css'),
    ];

    expect(files.filter((file) => variable.test(readFileSync(file, 'utf-8')))).toEqual([]);
  });

  it('has no file that paints with a colour of the old look', () => {
    const found = sourceFiles(sourceRoot).flatMap((file) =>
      usesOf(readFileSync(file, 'utf-8'), OLD_ONLY).map(
        (utility) => `${relative(sourceRoot, file).replaceAll('\\', '/')}: ${utility}`,
      ),
    );

    expect(found).toEqual([]);
  });

  describe('the scan itself', () => {
    it('sees a name of the old look, with its variant and its opacity', () => {
      expect(usesOf('<p className="bg-accent hover:text-ink-muted/80">', OLD_ONLY)).toEqual([
        'bg-accent',
        'text-ink-muted/80',
      ]);
      expect(usesOf('border-google-line aria-disabled:bg-surface-secondary', OLD_ONLY)).toEqual([
        'border-google-line',
        'bg-surface-secondary',
      ]);
    });

    it('takes the longest name, not the start of it', () => {
      expect(usesOf('bg-accent-hover', OLD_ONLY)).toEqual(['bg-accent-hover']);
    });

    it('ignores a longer name that merely starts with one, the browser accent colour, and the names that stayed', () => {
      expect(usesOf('bg-accent-foo bg-google-ish accent-brand', OLD_ONLY)).toEqual([]);
      expect(usesOf('bg-surface text-ink text-muted border-line-strong bg-cta', OLD_ONLY)).toEqual(
        [],
      );
    });
  });
});
