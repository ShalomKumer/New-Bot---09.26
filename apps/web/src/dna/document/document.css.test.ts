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

  it('puts the old look’s scroll padding off on a document, so the heading’s own margin is the whole distance', () => {
    expect(code).toMatch(/html:has\(\[data-document\]\)\s*\{\s*scroll-padding-top:\s*0;/);
  });

  it('clears the site’s bar and, on a phone, the bar of the index, then only the site’s bar from 900 px', () => {
    expect(code).toContain('scroll-margin-top: calc(65px + 49px + 16px)');
    expect(mediaBlock('(min-width: 900px)')).toContain('scroll-margin-top: calc(65px + 24px)');
  });

  it('leaves the words alone on paper: no bar, no index, no foot, no card around the text', () => {
    const print = mediaBlock('print');

    expect(print).toContain('> header');
    expect(print).toContain('> footer');
    expect(print).toContain('[data-document] > nav');
    expect(print).toMatch(/display:\s*none/);
    expect(print).toMatch(/box-shadow:\s*none/);
  });

  it('keeps all of it inside the new look: every rule names the scope or the page of a document', () => {
    const selectors = [...code.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((match) =>
      (match[2] ?? '').trim(),
    );

    for (const selector of selectors) {
      expect(selector, selector).toMatch(/data-look='dna'|data-document/);
    }
  });
});
