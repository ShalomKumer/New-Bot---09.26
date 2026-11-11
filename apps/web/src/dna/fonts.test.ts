/// <reference types="node" />
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Iron rule C1 (docs/compliance.md): a font only under an open licence, hosted by us, with its licence text kept beside it.
// Read from disk: with `css: false` in the vitest config a `?raw` CSS import comes back empty.
const dna = __dirname;
const sourceRoot = join(dna, '..');
const fontsDir = join(dna, 'fonts');
const faces = readFileSync(join(dna, 'fonts.css'), 'utf-8');
const tokens = readFileSync(join(dna, 'tokens.css'), 'utf-8');
const record = readFileSync(join(fontsDir, 'SOURCE.md'), 'utf-8');

/** Every file under `dir`, as a path relative to it with forward slashes. */
const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));

interface Face {
  readonly family: string;
  readonly file: string;
  readonly text: string;
}

/** The `@font-face` rules of `fonts.css`, with the file each one names. */
const parseFaces = (css: string): Face[] =>
  [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => {
    const text = match[1] as string;
    return {
      family: /font-family:\s*'([^']+)'/.exec(text)?.[1] ?? '',
      file: /src:\s*url\('([^']+)'\)/.exec(text)?.[1] ?? '',
      text,
    };
  });

describe('the fonts of the DNA (iron rule C1)', () => {
  const rules = parseFaces(faces);

  it('has a Hebrew and a Latin file for each of the two families, and no other face', () => {
    expect(rules.map((rule) => `${rule.family}: ${rule.file}`)).toEqual([
      'Rubik: ./fonts/rubik/rubik-hebrew-wght-normal.woff2',
      'Rubik: ./fonts/rubik/rubik-latin-wght-normal.woff2',
      'Suez One: ./fonts/suez-one/suez-one-hebrew-400-normal.woff2',
      'Suez One: ./fonts/suez-one/suez-one-latin-400-normal.woff2',
    ]);
  });

  it.each(rules.map((rule) => [rule.file, rule] as const))(
    '%s is a local woff2 file',
    (file, rule) => {
      // Local and relative: no host, so no visitor's address goes to a font provider (iron rule L7).
      expect(file.startsWith('./fonts/')).toBe(true);
      expect(file).not.toMatch(/^[a-z]+:|^\/\//i);
      const path = join(dna, file);
      expect(existsSync(path)).toBe(true);
      // A woff2 file starts with the four letters "wOF2".
      expect(readFileSync(path).subarray(0, 4).toString('latin1')).toBe('wOF2');
      // The text shows in a fallback font at once and the font replaces it when it arrives, never an invisible gap.
      expect(rule.text).toMatch(/font-display:\s*swap/);
    },
  );

  it('serves each script from the range of its own file', () => {
    for (const rule of rules) {
      const hebrew = rule.file.includes('hebrew');
      expect(rule.text).toMatch(
        hebrew ? /unicode-range:[^;]*U\+0590-05FF/ : /unicode-range:[^;]*U\+0000-00FF/,
      );
    }
  });

  it.each(['rubik', 'suez-one'])(
    'keeps the licence of %s beside the font: the SIL Open Font License 1.1, with a copyright line',
    (dir) => {
      const licence = readFileSync(join(fontsDir, dir, 'OFL.txt'), 'utf-8');

      expect(licence).toMatch(/^Copyright \d{4}/);
      expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1');
      expect(licence).toContain('PERMISSION & CONDITIONS');
    },
  );

  // The record names every file with the hash it had when it was read; a file replaced or added without a word fails here.
  it('has every file of the folder in SOURCE.md with the SHA-256 it has, and nothing else', () => {
    const listed = new Map(
      [...record.matchAll(/^\|\s*`([^`]+)`\s*\|[^|]*\|[^|]*\|\s*`([0-9a-f]{64})`\s*\|$/gm)].map(
        (match) => [match[1] as string, match[2] as string],
      ),
    );
    const onDisk = filesUnder(fontsDir).filter((file) => file !== 'SOURCE.md');

    expect([...listed.keys()].sort()).toEqual(onDisk.sort());
    for (const file of onDisk) {
      const hash = createHash('sha256')
        .update(readFileSync(join(fontsDir, file)))
        .digest('hex');
      expect([file, hash]).toEqual([file, listed.get(file)]);
    }
  });

  it('names the fonts first in the stacks, with the system fonts behind them', () => {
    expect(/--font-dna:\s*'Rubik',[^;]*sans-serif;/.test(tokens)).toBe(true);
    expect(/--font-display:\s*'Suez One',[^;]*serif;/.test(tokens)).toBe(true);
    // The fonts file is pulled in by the tokens, and in no other file.
    expect(tokens).toContain("@import './fonts.css';");
  });
});

describe('no font or stylesheet from another host (iron rules C1 and L7)', () => {
  const HOSTS =
    /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com/;

  /** The files of the app that a browser loads: the page, the styles and the code (tests excluded). */
  const loaded = (dir: string): string[] =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .filter(
        (file) =>
          ['.css', '.ts', '.tsx', '.html'].includes(extname(file)) && !/\.test\./.test(file),
      );

  it('names no font host in the page, the styles or the code', () => {
    const files = [...loaded(sourceRoot), join(sourceRoot, '..', 'index.html')];
    const found = files.filter((file) => HOSTS.test(readFileSync(file, 'utf-8')));

    expect(found.map((file) => relative(sourceRoot, file).replaceAll('\\', '/'))).toEqual([]);
  });
});
