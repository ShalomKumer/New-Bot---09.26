/// <reference types="node" />
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTACT_TOPIC_LABELS } from '../lib/contactTopics.js';
import { ACCESSIBILITY, ACCESSIBILITY_VERSION } from './accessibility.js';
import { DRAFT_NOTICE } from './documents.js';

/**
 * A tripwire, not a lock, the same as for the three documents (`documents.test.ts`): each entry is a version that was published and
 * the fingerprint of its text; the LAST one is the version on the site. To change the statement: move `ACCESSIBILITY_VERSION` to
 * today's date and ADD an entry here. Never edit an entry that was published.
 */
const PUBLISHED: readonly { version: string; sha256: string }[] = [
  {
    version: '2026-11-15',
    sha256: '85e263700472ae0304ed51f8330ca189ab86e69f1cb563f8b736ade3041b9842',
  },
  {
    // The way to write about accessibility is the contact form's own topic "נגישות", no longer "אחר" (stage 4, branch 6).
    version: '2026-11-18',
    sha256: '271bd6ecffc28b985977a83d567f0420c3602425179961815d14e974bde1be27',
  },
];

const fingerprint = (): string =>
  createHash('sha256').update(JSON.stringify(ACCESSIBILITY)).digest('hex');

const allText = (): string[] => [
  ACCESSIBILITY.title,
  ACCESSIBILITY.summary,
  ...ACCESSIBILITY.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]),
];

const sourceRoot = join(__dirname, '..');
const read = (path: string): string => readFileSync(join(sourceRoot, path), 'utf-8');

describe('the accessibility statement: its version and its text', () => {
  const latest = PUBLISHED[PUBLISHED.length - 1];

  it('is shown at the version that was last published, and versions only go forward', () => {
    expect(latest?.version).toBe(ACCESSIBILITY_VERSION);
    const versions = PUBLISHED.map((entry) => entry.version);
    expect(versions).toEqual([...versions].sort());
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('has the text that was published under that version', () => {
    expect(
      fingerprint(),
      `The text of the accessibility statement changed. Move ACCESSIBILITY_VERSION to a new date and add ` +
        `{ version, sha256: '${fingerprint()}' } to PUBLISHED - do not edit an old entry.`,
    ).toBe(latest?.sha256);
  });

  it('has no empty heading, summary, paragraph or item', () => {
    expect(ACCESSIBILITY.sections.length).toBeGreaterThan(0);
    for (const text of allText()) expect(text.trim()).not.toBe('');
    for (const section of ACCESSIBILITY.sections) {
      expect(section.paragraphs.length + (section.bullets?.length ?? 0)).toBeGreaterThan(0);
    }
  });
});

describe('the accessibility statement claims only what the site can back (iron rules H1, A6)', () => {
  it('says the site aims at the standard and that no outside audit was done: never that it meets it', () => {
    const text = allText().join('\n');

    expect(text).toContain('מכוון לתקן');
    expect(text).toContain('עוד לא עבר ביקורת נגישות של מומחה חיצוני');
    for (const claim of [
      'עומד בתקן',
      'עומדת בתקן',
      'מקיים את התקן',
      'מקיימת את התקן',
      'תואם לתקן',
      'תואם את התקן',
      'נגיש במלואו',
      'נגיש לחלוטין',
      'נגיש לכולם',
      'מאושר',
    ]) {
      expect(text, `the statement must not say "${claim}"`).not.toContain(claim);
    }
  });

  it('names a limit for what was not checked: the screen readers are an open blank, and what is not written was not tried', () => {
    const limit = ACCESSIBILITY.sections
      .find((section) => section.heading === 'מגבלות ידועות')
      ?.bullets?.find((item) => item.startsWith('בדיקה עם קורא מסך'));

    expect(limit).toContain('[');
    expect(limit).toContain('מה שלא נכתב כאן לא נבדק');
  });

  it('points to the contact form’s real topic "נגישות", and no longer to "אחר"', () => {
    expect(CONTACT_TOPIC_LABELS.accessibility).toBe('נגישות');
    expect(allText().join('\n')).toContain(`לבחור בנושא "${CONTACT_TOPIC_LABELS.accessibility}"`);
    expect(allText().join('\n')).not.toContain(`לבחור בנושא "${CONTACT_TOPIC_LABELS.other}"`);
  });

  it('keeps the draft notice for as long as a blank is in its text', () => {
    const blanks = allText().filter((text) => /\[[^\]]*\]/.test(text));

    expect(blanks.length).toBeGreaterThan(0);
    expect(DRAFT_NOTICE).not.toBeNull();
  });

  describe('each claim that code can show is tied to that code, so the claim goes when the code does', () => {
    it('the page is in Hebrew, right to left, with the language and the direction set', () => {
      expect(readFileSync(join(sourceRoot, '..', 'index.html'), 'utf-8')).toContain(
        '<html lang="he" dir="rtl">',
      );
    });

    it('every page has a skip link "דלג לתוכן"', () => {
      expect(read('dna/shell/PageShell.tsx')).toContain('דלג לתוכן');
      expect(read('components/layout/Layout.tsx')).toContain('דלג לתוכן');
    });

    it('the automatic checks it names exist: the pins of the colour pairs and of the lists', () => {
      expect(existsSync(join(sourceRoot, 'dna/tokens.test.ts'))).toBe(true);
      expect(existsSync(join(sourceRoot, 'test/lists.test.ts'))).toBe(true);
    });

    it('does not name a tool that is not installed (axe): it says only what runs', () => {
      const manifest = readFileSync(join(sourceRoot, '..', 'package.json'), 'utf-8');

      if (!/axe/i.test(manifest))
        expect(allText().join(String.fromCharCode(10))).not.toMatch(/axe/i);
    });

    it('a person who asks for less motion gets none: the new look stops every animation and transition', () => {
      const css = read('dna/tokens.css');
      const rule = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));

      expect(rule).toContain('animation-duration: 0.001ms !important');
      expect(rule).toContain('transition: none !important');
    });
  });
});
