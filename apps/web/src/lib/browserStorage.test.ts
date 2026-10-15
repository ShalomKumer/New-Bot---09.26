/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from '../contexts/ThemeContext.js';

const sourceRoot = join(__dirname, '..');

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : /\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );

// Every way a page can keep something on the device after the tab is gone.
const STORES = [
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'openDatabase',
  'document.cookie',
  'cookieStore',
  'caches',
  'serviceWorker',
  'CacheStorage',
  'StorageManager',
];

describe('what the web app keeps on the device (iron rule S9)', () => {
  // After a sign-out nothing of the account may stay where the next person can reach it. The cheapest way
  // to be sure is to keep nothing: the session is the API's httpOnly cookies, and the page holds the
  // person in memory only. A new use of any store fails here until someone decides it is safe - and then
  // it is added below with the reason, and cleared on a sign-out.
  it('uses no browser store but the theme, which belongs to no account', () => {
    const users: Record<string, string[]> = {};
    for (const file of sources(sourceRoot)) {
      // The code, not what a comment says about a cache or a cookie.
      const text = readFileSync(file, 'utf-8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      const found = STORES.filter((store) => new RegExp(`\\b${store}\\b`).test(text));
      if (found.length > 0) users[relative(sourceRoot, file).replaceAll('\\', '/')] = found;
    }

    expect(users).toEqual({ 'contexts/ThemeContext.tsx': ['localStorage'] });
  });

  it('keeps nothing in the theme store but the theme itself', () => {
    expect(THEME_STORAGE_KEY).toBe('theme');
    const text = readFileSync(join(sourceRoot, 'contexts/ThemeContext.tsx'), 'utf-8');
    const writes = [...text.matchAll(/localStorage\.(setItem|removeItem|clear)\(\s*([^,)]+)/g)];

    expect(writes.map((match) => [match[1], match[2]])).toEqual([['setItem', 'THEME_STORAGE_KEY']]);
  });
});
