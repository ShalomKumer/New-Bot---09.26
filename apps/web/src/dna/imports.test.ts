/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceFiles } from '../test/sourceFiles.js';

// The other half of "the two looks do not mix" (docs/design/foundations.md, ADR-1): names of colours are in looks.test.ts, and
// this is about components. A component of the DNA draws with the DNA's tokens, so it cannot be built from a component of the old
// look; and a file that is written in the DNA does not also use the old look's pieces, because a page is all one or all the other.
//
// A rebuilt page keeps its logic in files beside it (a hook, its rules), and those draw nothing, so they belong to neither look: a
// file is of the old look when it is in `components/` or it imports a file that is (so a page that wraps an old component is old,
// and so is anything that imports that page). A file that imports the DNA must not be of the old look.

const sourceRoot = join(__dirname, '..');
const dnaRoot = __dirname;
/** The pieces of the old look: its components by kind, and its pages. */
const OLD_LOOK = ['components', 'pages'].map((name) => join(sourceRoot, name));
/** The one file outside the DNA that may name both: the router lazy-loads the development gallery of the DNA. */
const ROUTER = join(sourceRoot, 'App.tsx');

/** The modules a file imports (`from '...'` and `import('...')`), as written. */
const importsOf = (text: string): string[] =>
  [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*)'([^']+)'/g)].map((match) => match[1] as string);

/** Where an import of `file` points, when it is relative; otherwise nothing (a package). */
const targetOf = (file: string, specifier: string): string | undefined =>
  specifier.startsWith('.') ? resolve(dirname(file), specifier) : undefined;

const inside = (path: string, folders: readonly string[]): boolean =>
  folders.some(
    (folder) => path === folder || path.startsWith(`${folder}\\`) || path.startsWith(`${folder}/`),
  );

/** The files of the old look, from the files it starts with and what each file imports: those, and every file that imports one of them. */
export const oldLookOf = (
  imports: ReadonlyMap<string, readonly string[]>,
  seeds: readonly string[],
): Set<string> => {
  const old = new Set(seeds);
  for (let grew = true; grew;) {
    grew = false;
    for (const [file, targets] of imports) {
      if (!old.has(file) && targets.some((target) => old.has(target))) {
        old.add(file);
        grew = true;
      }
    }
  }
  return old;
};

/** The source files a file imports, resolved (`./x.js` is `x.ts` or `x.tsx`); a package and a file that is not source are left out. */
const filesImportedBy = (file: string, known: ReadonlySet<string>): string[] =>
  importsOf(readFileSync(file, 'utf-8')).flatMap((specifier) => {
    const target = targetOf(file, specifier);
    if (target === undefined) return [];
    const bare = target.replace(/\.js$/, '');
    return [`${bare}.ts`, `${bare}.tsx`].filter((candidate) => known.has(candidate));
  });

/** The imports of `file` that point into `folders`, as `file -> specifier`. */
const importsInto = (
  file: string,
  folders: readonly string[],
  text = readFileSync(file, 'utf-8'),
): string[] =>
  importsOf(text)
    .filter((specifier) => {
      const target = targetOf(file, specifier);
      return target !== undefined && inside(target, folders);
    })
    .map((specifier) => `${relative(sourceRoot, file).replaceAll('\\', '/')} -> ${specifier}`);

describe('the two looks do not share components (docs/design/foundations.md, ADR-1)', () => {
  const files = sourceFiles(sourceRoot);

  it('builds the DNA from the DNA: no file of src/dna imports a component or a page of the old look', () => {
    const used = files
      .filter((file) => inside(file, [dnaRoot]))
      .flatMap((file) => importsInto(file, OLD_LOOK));

    expect(used).toEqual([]);
  });

  it('keeps a file in one look: none that imports the DNA is of the old look, which is what imports a component of it', () => {
    const known = new Set(files);
    const imports = new Map(files.map((file) => [file, filesImportedBy(file, known)]));
    const old = oldLookOf(
      imports,
      files.filter((file) => inside(file, [join(sourceRoot, 'components')])),
    );
    const both = files
      .filter((file) => !inside(file, [dnaRoot]) && file !== ROUTER)
      .filter((file) => importsInto(file, [dnaRoot]).length > 0 && old.has(file))
      .map((file) => relative(sourceRoot, file).replaceAll('\\', '/'));

    expect(both).toEqual([]);
  });

  describe('the old look, followed through what imports it', () => {
    const graph = new Map<string, readonly string[]>([
      ['components/Button', []],
      ['pages/OldPage', ['components/Button']],
      ['pages/useRules', []],
      ['pages/NewPage', ['dna/Button', 'pages/useRules']],
      ['pages/WrapsOldPage', ['dna/Button', 'pages/OldPage']],
      ['App', ['pages/OldPage', 'pages/NewPage']],
    ]);

    it('is the components, and what imports them, and what imports that', () => {
      expect([...oldLookOf(graph, ['components/Button'])].sort()).toEqual([
        'App',
        'components/Button',
        'pages/OldPage',
        'pages/WrapsOldPage',
      ]);
    });

    it('leaves a file that draws nothing, and a rebuilt page that uses only it, out', () => {
      const old = oldLookOf(graph, ['components/Button']);

      expect(old.has('pages/useRules')).toBe(false);
      expect(old.has('pages/NewPage')).toBe(false);
    });

    it('stops at a cycle', () => {
      const cycle = new Map<string, readonly string[]>([
        ['a', ['b']],
        ['b', ['a', 'components/Button']],
      ]);

      expect([...oldLookOf(cycle, ['components/Button'])].sort()).toEqual([
        'a',
        'b',
        'components/Button',
      ]);
    });
  });

  describe('the scan itself', () => {
    const file = join(sourceRoot, 'dna', 'ui', 'buttons', 'Example.tsx');

    it('sees an import of the old look from a file of the DNA, written either way', () => {
      const text =
        "import { Button } from '../../../components/ui/Button.js';\nconst x = import('../../../pages/HomePage.js');";

      expect(importsInto(file, OLD_LOOK, text)).toEqual([
        'dna/ui/buttons/Example.tsx -> ../../../components/ui/Button.js',
        'dna/ui/buttons/Example.tsx -> ../../../pages/HomePage.js',
      ]);
    });

    it('does not take a package, a sibling of the DNA or a folder that only starts like the old look', () => {
      const text =
        "import { useState } from 'react';\nimport { Icon } from '../../icons/Icon.js';\nimport { x } from '../../../components-extra/x.js';";

      expect(importsInto(file, OLD_LOOK, text)).toEqual([]);
    });
  });
});
