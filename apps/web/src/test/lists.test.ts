/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listTags } from './listTags.js';
import { sourceFiles } from './sourceFiles.js';

const sourceRoot = join(__dirname, '..');

/** The code, not what a comment says about a list. */
const withoutComments = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
    .replace(/^\s*\/\/.*$/gm, (comment) => comment.replace(/[^\n]/g, ' '));

describe('lists (iron rule A5, docs/design.md, rule 7)', () => {
  // Tailwind's reset takes the markers off every list, and Safari's screen reader then stops announcing it as one.
  // `role="list"` on the element gives it back, so every `<ul>` and `<ol>` of the app carries it - one rule, no exceptions.
  it('gives every ul and ol of the app role="list"', () => {
    const without: string[] = [];
    for (const file of sourceFiles(sourceRoot)) {
      if (!file.endsWith('.tsx')) continue;
      const text = withoutComments(readFileSync(file, 'utf-8'));
      for (const tag of listTags(text)) {
        if (!/\brole="list"/.test(tag.text)) {
          without.push(`${relative(sourceRoot, file).replaceAll('\\', '/')}:${tag.line}`);
        }
      }
    }

    expect(without).toEqual([]);
  });

  describe('the scan itself', () => {
    it('reads a tag whose attributes run over several lines', () => {
      const tags = listTags('<div>\n  <ul\n    id="menu"\n    role="list"\n  >\n</div>');

      expect(tags).toHaveLength(1);
      expect(tags[0]?.line).toBe(2);
      expect(tags[0]?.text).toContain('role="list"');
    });

    it('does not stop at a > inside an expression or a quoted value', () => {
      const [tag] = listTags('<ul onClick={() => open()} title="a > b" role="list">');

      expect(tag?.text.endsWith('role="list">')).toBe(true);
    });

    it('sees a list without the role, and ignores other elements that start the same way', () => {
      const tags = listTags('<ol className="x"><option>1</option><ul>');

      expect(tags.map((tag) => /role="list"/.test(tag.text))).toEqual([false, false]);
      expect(tags).toHaveLength(2);
    });

    it('does not mistake <ul> for a longer tag name', () => {
      expect(listTags('<ulx><olive>')).toEqual([]);
    });
  });
});
