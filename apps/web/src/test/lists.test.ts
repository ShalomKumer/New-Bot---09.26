/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listTags } from './listTags.js';
import { sourceFiles } from './sourceFiles.js';

const sourceRoot = join(__dirname, '..');

/** `role="list"` as an attribute of its own: not `data-role` and not `aria-role`. */
const HAS_LIST_ROLE = /(?<![\w-])role="list"/;

describe('lists (iron rule A5, docs/design.md, rule 7)', () => {
  // Tailwind's reset takes the markers off every list, and Safari's screen reader then stops announcing it as one.
  // `role="list"` on the element gives it back, so every `<ul>` and `<ol>` of the app carries it - one rule, no exceptions.
  it('gives every ul and ol of the app role="list"', () => {
    const without: string[] = [];
    for (const file of sourceFiles(sourceRoot)) {
      if (!file.endsWith('.tsx')) continue;
      // Comments are not stripped: a list named in a comment fails loudly (reword the comment), while a scan that took a
      // `/*` inside a string for a comment would skip real lists without a word.
      for (const tag of listTags(readFileSync(file, 'utf-8'))) {
        if (!HAS_LIST_ROLE.test(tag.text)) {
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

    it('does not stop at a brace or a quote inside a string of an expression', () => {
      const [tag] = listTags('<ul title={"}"} className={\'a}\'} role="list">');

      expect(tag?.text.endsWith('role="list">')).toBe(true);
    });

    it('sees a list without the role, and ignores other elements that start the same way', () => {
      const tags = listTags('<ol className="x"><option>1</option><ul>');

      expect(tags.map((tag) => HAS_LIST_ROLE.test(tag.text))).toEqual([false, false]);
      expect(tags).toHaveLength(2);
    });

    it('does not take data-role or aria-role for the role', () => {
      const [tag] = listTags('<ul data-role="list" aria-role="list">');

      expect(HAS_LIST_ROLE.test(tag?.text ?? '')).toBe(false);
      expect(HAS_LIST_ROLE.test('<ul role="list">')).toBe(true);
    });

    it('does not mistake <ul> for a longer tag name', () => {
      expect(listTags('<ulx><olive>')).toEqual([]);
    });
  });
});
