/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceFiles } from '../test/sourceFiles.js';

// The other half of "the two looks do not mix" (docs/design/foundations.md, ADR-1): names of colours are in looks.test.ts, and
// this is about components. A component of the DNA draws with the DNA's tokens, so it cannot be built from a component of the old
// look; and a file that is written in the DNA does not also use the old look's pieces, because a page is all one or all the other.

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

  it('keeps a file in one look: none that imports the DNA also imports a component of the old look', () => {
    const both = files
      .filter((file) => !inside(file, [dnaRoot]) && file !== ROUTER)
      .filter(
        (file) => importsInto(file, [dnaRoot]).length > 0 && importsInto(file, OLD_LOOK).length > 0,
      )
      .map((file) => relative(sourceRoot, file).replaceAll('\\', '/'));

    expect(both).toEqual([]);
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
