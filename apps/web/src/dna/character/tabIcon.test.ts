/// <reference types="node" />
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hexToRgb, readTokens, type Theme } from '../../test/colors.js';
import { EYE_CENTRES, FACES } from './faces.js';

// The tab icon (docs/design/tab-icon.md) is the one drawing of Or that React does not draw: files in `public/`, served as they are.
// A file cannot read the site's colour tokens, so this holds it to them, to the drawing, and to the page that links it. From disk.
const webRoot = join(__dirname, '..', '..', '..');
const publicDir = join(webRoot, 'public');
const text = (...parts: string[]): string => readFileSync(join(webRoot, ...parts), 'utf-8');
const picture = (name: string): Buffer => readFileSync(join(publicDir, name));

const PNG_SIGNATURE = '89504e470d0a1a0a';

describe('the icon links of the page', () => {
  it('names the three files, and each of them is there', () => {
    const links = [...text('index.html').matchAll(/<link\b([^>]*?)\s*\/?>/g)]
      .map((match) => (match[1] ?? '').trim().replace(/\s+/g, ' '))
      .filter((attributes) => /rel="(icon|apple-touch-icon)"/.test(attributes));

    // The `.ico` says its one size, so that a browser that reads SVG takes the SVG.
    expect(links).toEqual([
      'rel="icon" href="/favicon.ico" sizes="32x32"',
      'rel="icon" href="/icon.svg" type="image/svg+xml"',
      'rel="apple-touch-icon" href="/apple-touch-icon.png"',
    ]);
    for (const name of ['favicon.ico', 'icon.svg', 'apple-touch-icon.png']) {
      expect(existsSync(join(publicDir, name)), name).toBe(true);
    }
  });
});

describe('public/icon.svg', () => {
  const svg = () => text('public', 'icon.svg');
  const drawing = () => text('src', 'dna', 'character', 'OrDrawing.tsx');

  it('carries nothing that runs or reaches outside the file', () => {
    expect(svg()).not.toMatch(
      /<script|<foreignObject|\son[a-z]+\s*=|href\s*=|url\(|@import|data:/i,
    );
  });

  it('is the drawing of the site: the body, the wicks, the calm face and the eyes', () => {
    const body = /const BODY =\s*'([^']+)'/.exec(drawing())?.[1];
    // The two wicks are the paths the component writes out in its markup.
    const wicks = [...drawing().matchAll(/<path d="([^"]+)" \/>/g)].map((match) => match[1]);
    const paths = [...svg().matchAll(/<path\b[^>]*?\sd="([^"]+)"/g)].map((match) => match[1]);
    const eyes = [...svg().matchAll(/<circle cx="(\d+)" cy="(\d+)"/g)].map((match) => [
      Number(match[1]),
      Number(match[2]),
    ]);

    expect(body).toBeDefined();
    expect(wicks).toHaveLength(2);
    expect(new Set(paths)).toEqual(
      new Set([body, ...wicks, ...FACES.calm.brows, FACES.calm.mouth]),
    );
    expect(eyes).toEqual(EYE_CENTRES.map(([x, y]) => [x, y]));
  });

  it('shows the whole figure, with its fill and its shadow printed off the outline as drawn', () => {
    expect(svg()).toContain('viewBox="3.5 21 200 200"');
    expect(svg()).toContain('transform="translate(10 9)"');
    expect(svg()).toContain('transform="translate(5 4)"');
  });

  it('takes its colours from the tokens, in light as attributes and in dark in one media query', () => {
    const tokens = text('src', 'dna', 'tokens.css');
    const light: Theme = readTokens(tokens, /^@theme\s*\{/m);
    const dark: Theme = readTokens(tokens, /^\.dark\s*\{/m);
    const found = (pattern: RegExp) => hexToRgb(pattern.exec(svg())?.[1] ?? '');

    // Light: plain attributes, so the icon is whole even where a style is refused.
    expect(found(/class="shadow"[^>]*?\sfill="(#[0-9a-f]{6})"/)).toEqual(light['or-mark-shadow']);
    expect(found(/class="fill"[^>]*?\sfill="(#[0-9a-f]{6})"/)).toEqual(light['or-mark-fill']);
    expect(found(/class="line"[^>]*?\sstroke="(#[0-9a-f]{6})"/)).toEqual(light['ink']);
    expect(found(/class="brows-mouth"[^>]*?\sstroke="(#[0-9a-f]{6})"/)).toEqual(light['fixed-ink']);
    expect(found(/class="eyes"[^>]*?\sfill="(#[0-9a-f]{6})"/)).toEqual(light['fixed-ink']);
    // Dark: the theme's own, as the mark of the header has them. The face stays the fixed ink in both.
    expect(found(/\.line \{ stroke: (#[0-9a-f]{6})/)).toEqual(dark['ink']);
    expect(found(/\.fill \{ fill: (#[0-9a-f]{6})/)).toEqual(dark['or-mark-fill']);
    expect(found(/\.shadow \{ fill: (#[0-9a-f]{6})/)).toEqual(dark['or-mark-shadow']);
  });

  it('has no style but the one for a dark browser', () => {
    const styles = [...svg().matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) =>
      (match[1] ?? '').trim(),
    );

    expect(styles).toHaveLength(1);
    expect(styles[0]).toMatch(/^@media \(prefers-color-scheme: dark\) \{[\s\S]*\}$/);
    expect(styles[0]?.match(/@/g)).toHaveLength(1);
  });
});

describe('the two pictures drawn once', () => {
  it('favicon.ico holds one picture: a PNG of 32 by 32', () => {
    const ico = picture('favicon.ico');
    const png = ico.subarray(22);

    // The header of an icon file: reserved 0, kind 1 (icon), one picture; then its size, where it starts and how long it is.
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 1]);
    expect([ico[6], ico[7]]).toEqual([32, 32]);
    expect([ico.readUInt32LE(14), ico.readUInt32LE(18)]).toEqual([png.length, 22]);
    expect(png.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([32, 32]);
  });

  it('apple-touch-icon.png is 180 by 180 with no transparency at all (a phone paints it black)', () => {
    const png = picture('apple-touch-icon.png');

    expect(png.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
    // Colour type 2 is red, green and blue with no alpha channel; `tRNS` would add transparency back.
    expect(png[25]).toBe(2);
    expect(png.includes('tRNS')).toBe(false);
  });

  it('are the files the record names, byte for byte', () => {
    const record = text('..', '..', 'docs', 'design', 'tab-icon.md');

    for (const name of ['favicon.ico', 'apple-touch-icon.png']) {
      const hash = createHash('sha256').update(picture(name)).digest('hex');
      expect(record, name).toContain(hash);
    }
  });
});
