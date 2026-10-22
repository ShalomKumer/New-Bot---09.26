/// <reference types="node" />
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** The web app's own source files (`.ts` and `.tsx`, tests left out), found under `dir`, for the tests that read the code itself. */
export const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(dir, entry.name))
      : /\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );
