/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from './contexts/ThemeContext.js';

// The page is served under a content security policy that allows scripts from the site only (`deploy/caddy/Caddyfile`), so the one
// script it needs before React - the saved theme - is a file, and nothing in the page may be inline. Read from disk, like the font tests.
const webRoot = join(__dirname, '..');
const html = readFileSync(join(webRoot, 'index.html'), 'utf-8');
const themeScript = readFileSync(join(webRoot, 'public', 'theme.js'), 'utf-8');
const viteConfig = readFileSync(join(webRoot, 'vite.config.ts'), 'utf-8');

/** Every `<script ...>` tag of the page, as its attributes. */
const scriptTags = (): string[] =>
  [...html.matchAll(/<script\b([^>]*)>/gi)].map((match) => (match[1] ?? '').trim());

afterEach(() => {
  document.documentElement.classList.remove('dark');
  window.localStorage.clear();
});

describe('index.html under a content security policy', () => {
  it('has no inline script: every script names its file', () => {
    const tags = scriptTags();

    expect(tags.length).toBeGreaterThan(0);
    for (const attributes of tags) expect(attributes, attributes).toMatch(/\bsrc="[^"]+"/);
  });

  it('has no inline style, no event handler attribute and no javascript: address', () => {
    expect(html).not.toMatch(/<style\b/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/javascript:/i);
  });

  it('loads the theme script first, as a plain blocking script, so a dark page never flashes white', () => {
    const [first, ...rest] = scriptTags();

    expect(first).toBe('src="/theme.js"');
    // The module that starts the app comes after it, and the theme script is not deferred, async or a module.
    expect(rest.some((attributes) => attributes.includes('type="module"'))).toBe(true);
    expect(html.indexOf('/theme.js')).toBeLessThan(html.indexOf('/src/main.tsx'));
    expect(first).not.toMatch(/defer|async|module/);
  });

  it('keeps every asset a file: Vite is told never to write one into the page as a data: address', () => {
    expect(viteConfig).toMatch(/assetsInlineLimit:\s*0\b/);
  });
});

describe('public/theme.js', () => {
  /** Runs the file the way the page does: as a plain script element in the document. */
  const run = (): void => {
    const script = document.createElement('script');
    script.textContent = themeScript;
    document.head.appendChild(script);
    script.remove();
  };

  it('puts the dark class on the page when the saved theme is dark', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    run();

    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('leaves the page light for light, for nothing saved and for a value that is not a theme', () => {
    for (const saved of [null, 'light', 'DARK', '', 'blue']) {
      document.documentElement.classList.remove('dark');
      window.localStorage.clear();
      if (saved !== null) window.localStorage.setItem(THEME_STORAGE_KEY, saved);

      run();

      expect(document.documentElement.classList.contains('dark'), String(saved)).toBe(false);
    }
  });

  it('does not break the page when the browser will not give storage', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
    // An error inside a script is not thrown to whoever added it: the window is told, as the browser's console would be.
    const errors: unknown[] = [];
    const listener = (event: ErrorEvent): void => {
      errors.push(event.error);
    };
    window.addEventListener('error', listener);
    try {
      run();
      expect(errors).toEqual([]);
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    } finally {
      window.removeEventListener('error', listener);
      if (original !== undefined) Object.defineProperty(window, 'localStorage', original);
    }
  });

  it('reads the key the app writes: the two cannot drift apart', () => {
    expect(THEME_STORAGE_KEY).toBe('theme');
    expect(themeScript).toContain(`localStorage.getItem('${THEME_STORAGE_KEY}')`);
  });
});
