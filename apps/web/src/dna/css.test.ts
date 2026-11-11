/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The tests of the DNA read its stylesheets as text, so a comment that closes too early (a path such as `fonts/*/OFL.txt` holds
// the two characters that end a comment) leaves words in the file as CSS, and no other test notices: prettier did, once.
const stylesheets = readdirSync(__dirname).filter((name) => name.endsWith('.css'));

/** `css` without its comments. */
const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

describe.each(stylesheets)('%s', (name) => {
  const css = readFileSync(join(__dirname, name), 'utf-8');
  const code = withoutComments(css);

  it('closes every comment where it ends, and opens none it does not close', () => {
    expect(code).not.toContain('*/');
    expect(code).not.toContain('/*');
  });

  it('has balanced braces', () => {
    expect(code.split('{').length).toBe(code.split('}').length);
  });
});

describe('fonts.css', () => {
  it('holds nothing but comments and @font-face rules', () => {
    const rest = withoutComments(readFileSync(join(__dirname, 'fonts.css'), 'utf-8')).replace(
      /@font-face\s*\{[^}]*\}/g,
      '',
    );

    expect(rest.trim()).toBe('');
  });
});

describe('the scan itself', () => {
  it('sees a comment that closes too early', () => {
    const broken = '/* see fonts/*/OFL.txt for the licence */ @font-face { font-family: x; }';

    expect(withoutComments(broken)).toContain('*/');
  });
});
