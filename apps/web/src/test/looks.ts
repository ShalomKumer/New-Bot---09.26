/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

// What the two tests that keep the looks apart (dna/looks.test.ts, dna/imports.test.ts) share: which file is of which look. A page that
// has been rebuilt is a file in `pages/` that imports the DNA; a page that has not is one that imports `components/`. A file that
// draws nothing (a hook, the rules of a form) belongs to neither.

/** The modules a file imports (`from '...'` and `import('...')`), as written. */
export const importsOf = (text: string): string[] =>
  [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*)'([^']+)'/g)].map((match) => match[1] as string);

/** Where an import of `file` points, when it is relative; otherwise nothing (a package). */
export const targetOf = (file: string, specifier: string): string | undefined =>
  specifier.startsWith('.') ? resolve(dirname(file), specifier) : undefined;

/** Whether `path` is one of `folders` or in one of them (either kind of slash). */
export const inside = (path: string, folders: readonly string[]): boolean =>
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
export const filesImportedBy = (file: string, known: ReadonlySet<string>): string[] =>
  importsOf(readFileSync(file, 'utf-8')).flatMap((specifier) => {
    const target = targetOf(file, specifier);
    if (target === undefined) return [];
    const bare = target.replace(/\.js$/, '');
    return [`${bare}.ts`, `${bare}.tsx`].filter((candidate) => known.has(candidate));
  });

/** The files of the old look among `files`: those in `components/`, and what imports them, and what imports that. */
export const oldLookFiles = (files: readonly string[], sourceRoot: string): Set<string> => {
  const known = new Set(files);
  const imports = new Map(files.map((file) => [file, filesImportedBy(file, known)]));
  return oldLookOf(
    imports,
    files.filter((file) => inside(file, [join(sourceRoot, 'components')])),
  );
};

/** Whether a file imports anything in the DNA's folder. */
export const importsTheDna = (file: string, dnaRoot: string): boolean =>
  importsOf(readFileSync(file, 'utf-8')).some((specifier) => {
    const target = targetOf(file, specifier);
    return target !== undefined && inside(target, [dnaRoot]);
  });
