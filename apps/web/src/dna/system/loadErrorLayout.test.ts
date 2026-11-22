/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceFiles } from '../../test/sourceFiles.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from './loadErrorLayout.js';

const sourceRoot = join(__dirname, '..', '..');
const pagesRoot = join(sourceRoot, 'pages');

describe('the column around the card of a page that did not load (decided 2026-11-22: centred on the page)', () => {
  it('is a whole class name, so that Tailwind finds it', () => {
    expect(COLUMN_OPENS_FOR_LOAD_ERROR).toBe('has-[[data-load-error]]:max-w-none');
  });

  // A page whose content sits in a narrow column starts that column at the edge of the page: the card inside it would be centred in
  // the column and not on the page. The class opens the column when it holds the card.
  it('is on the narrow column of every page that shows PageLoadError', () => {
    const without: string[] = [];
    for (const file of sourceFiles(pagesRoot)) {
      if (!file.endsWith('.tsx') || file.endsWith('.test.tsx')) continue;
      const source = readFileSync(file, 'utf-8');
      if (!source.includes('<PageLoadError') || !source.includes('max-w-3xl')) continue;
      // In the class of the column, not only imported: the import alone leaves the column narrow.
      if (!source.includes('${COLUMN_OPENS_FOR_LOAD_ERROR}')) {
        without.push(relative(sourceRoot, file).replaceAll('\\', '/'));
      }
    }

    expect(without).toEqual([]);
  });
});
