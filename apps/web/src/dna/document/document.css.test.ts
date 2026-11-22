/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The stylesheet of the page of a document, read as text (the way `dna/css.test.ts` reads the others): what a class cannot say is in
// it, and a mistake there shows in no other test - a heading that lands under the bar, a glide for someone who asked for none.
const css = readFileSync(join(__dirname, 'document.css'), 'utf-8');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of the first `@media (query) { ... }` block, braces matched. */
const mediaBlock = (query: string): string => {
  const start = code.indexOf(`@media ${query}`);
  if (start === -1) return '';
  const open = code.indexOf('{', start);
  let depth = 0;
  for (let at = open; at < code.length; at += 1) {
    if (code[at] === '{') depth += 1;
    if (code[at] === '}') depth -= 1;
    if (depth === 0) return code.slice(open + 1, at);
  }
  return '';
};

describe('document.css', () => {
  it('closes every comment where it ends, and has balanced braces', () => {
    expect(code).not.toContain('*/');
    expect(code).not.toContain('/*');
    expect(code.split('{').length).toBe(code.split('}').length);
  });

  it('lets the page glide to a section only for someone who has not asked for less motion', () => {
    const rest = code.replace(mediaBlock('(prefers-reduced-motion: no-preference)'), '');

    expect(mediaBlock('(prefers-reduced-motion: no-preference)')).toContain(
      'scroll-behavior: smooth',
    );
    expect(rest).not.toContain('scroll-behavior');
  });

  it('keeps the band of the bars clear for the whole page, so a link reached backwards is not focused behind them', () => {
    // The page, not only a heading, clears the site’s bar and, on a phone, the bar of the index: a focused link is scrolled into
    // view by the same band. The padding the page has for a bar of its own (globals.css) is replaced on a document, never added to.
    expect(code).toMatch(
      /html:has\(\[data-document\]\)\s*\{\s*scroll-padding-top:\s*calc\(65px \+ 49px\);/,
    );
    expect(mediaBlock('(min-width: 900px)')).toMatch(
      /html:has\(\[data-document\]\)\s*\{\s*scroll-padding-top:\s*65px;/,
    );
  });

  it('adds only a little air above a heading on top of that band: 16 px on a phone, 24 px from 900 px', () => {
    expect(code).toMatch(/\.document-heading\s*\{\s*scroll-margin-top:\s*16px;/);
    expect(mediaBlock('(min-width: 900px)')).toMatch(
      /\.document-heading\s*\{\s*scroll-margin-top:\s*24px;/,
    );
  });

  it('leaves the words alone on paper: no bar, no index, no foot, no card around the text', () => {
    const print = mediaBlock('print');

    expect(print).toContain(':has(> main [data-document]) > :is(header, footer)');
    expect(print).toContain('[data-document] > nav');
    expect(print).toMatch(/display:\s*none/);
    expect(print).toMatch(/box-shadow:\s*none/);
  });

  it('keeps all of it to the page of a document: every rule names that page or its headings', () => {
    const selectors = [...code.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((match) =>
      (match[2] ?? '').trim(),
    );

    for (const selector of selectors) {
      expect(selector, selector).toMatch(/data-document|document-heading/);
    }
  });
});
