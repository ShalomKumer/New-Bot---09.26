/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readTokens } from '../test/colors.js';
import { importsTheDna, inside, oldLookFiles } from '../test/looks.js';
import { sourceFiles } from '../test/sourceFiles.js';

// The old look and the DNA are two looks in one app until the last page moves (docs/design/foundations.md, ADR-1), and a page
// is all one or all the other. A colour name that only one look has, used in the other one's files, is the mix: it paints
// nothing (the old look has no `bg-cta`) or the wrong thing. The names come from the two token files, not from a list here.

const sourceRoot = join(__dirname, '..');
const dnaRoot = __dirname;
const dna = readFileSync(join(dnaRoot, 'tokens.css'), 'utf-8');
const old = readFileSync(join(sourceRoot, 'styles', 'globals.css'), 'utf-8');

const oldNames = Object.keys(readTokens(old, /^@theme\s*\{/m));
const sharedNames = Object.keys(readTokens(dna, /^\[data-look='dna'\]\s*\{/m));
/** What only the DNA has, and what only the old look has. */
const dnaOnly = Object.keys(readTokens(dna, /^@theme\s*\{/m));
const oldOnly = oldNames.filter((name) => !sharedNames.includes(name));

const UTILITIES =
  'bg|text|border(?:-[xytrblse])?|outline|ring|fill|stroke|divide|decoration|placeholder|caret|accent|shadow|from|via|to';

/** The utilities in `text` that paint with one of `names` (`bg-cta`, `hover:text-link/80`), as written. */
const usesOf = (text: string, names: readonly string[]): string[] => {
  if (names.length === 0) return [];
  const alternatives = [...names].sort((a, b) => b.length - a.length).join('|');
  const utility = new RegExp(
    `(?<![\\w-])(?:${UTILITIES})-(?:${alternatives})(?:/[\\w.%[\\]]+)?(?![\\w-])`,
    'g',
  );
  return text.match(utility) ?? [];
};

const files = sourceFiles(sourceRoot);
/** The files of the old look: those in `components/`, and what imports them. A rebuilt page imports the DNA and none of them. */
const oldLook = oldLookFiles(files, sourceRoot);

/** Every `file: utility` of the files that `chosen` picks which use one of `names`. */
const mixes = (chosen: (file: string) => boolean, names: readonly string[]): string[] =>
  files
    .filter(chosen)
    .flatMap((file) =>
      usesOf(readFileSync(file, 'utf-8'), names).map(
        (utility) => `${relative(sourceRoot, file).replaceAll('\\', '/')}: ${utility}`,
      ),
    );

describe('the two looks do not mix (docs/design/foundations.md, ADR-1)', () => {
  it('has names that only the DNA has, and names that only the old look has', () => {
    expect(dnaOnly).toContain('cta');
    expect(oldOnly).toContain('accent');
    expect(oldOnly).not.toContain('surface');
    expect(dnaOnly).not.toContain('surface');
  });

  it('keeps the old look out of the DNA: no file of src/dna uses a colour that only the old look has', () => {
    expect(mixes((file) => inside(file, [dnaRoot]), oldOnly)).toEqual([]);
  });

  // A page that wants the DNA's colours is wrapped in `DnaRoot` (the shell does it) and written with the DNA's components: a page that
  // has been rebuilt is one that imports the DNA, and a `text-muted` or a `bg-cta` in a file of the old look paints nothing.
  it('keeps a rebuilt page out of the old look: no file that imports the DNA uses a colour that only the old look has', () => {
    const rebuilt = (file: string) => !inside(file, [dnaRoot]) && importsTheDna(file, dnaRoot);

    expect(mixes(rebuilt, oldOnly)).toEqual([]);
  });

  it('keeps the DNA out of the old look: no file of the old look uses a colour that only the DNA has', () => {
    const ofTheOldLook = (file: string) => !inside(file, [dnaRoot]) && oldLook.has(file);

    expect(mixes(ofTheOldLook, dnaOnly)).toEqual([]);
  });

  describe('the scan itself', () => {
    it('sees a name of the other look, with its variant and its opacity', () => {
      expect(usesOf('<p className="bg-accent hover:text-ink-muted">', oldOnly)).toEqual([
        'bg-accent',
        'text-ink-muted',
      ]);
      expect(usesOf('aria-disabled:hover:bg-cta/50 border-t-danger-text', dnaOnly)).toEqual([
        'bg-cta/50',
        'border-t-danger-text',
      ]);
    });

    it('ignores a longer name that merely starts with one, and the names both looks have', () => {
      expect(usesOf('text-muted-foo bg-surface text-ink border-line-strong', dnaOnly)).toEqual([]);
      expect(usesOf('bg-surface text-ink border-line-strong text-up', oldOnly)).toEqual([]);
    });

    it('does not take a word that is only part of a longer one', () => {
      expect(usesOf('context-link bg-link-ish', dnaOnly)).toEqual([]);
    });
  });
});
