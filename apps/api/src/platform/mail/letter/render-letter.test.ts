import { describe, expect, it } from 'vitest';
import type { Letter } from './letter.types.js';
import { LetterLinkError, renderLetter } from './render-letter.js';
import { line, ltr, strong } from './runs.js';

const SITE = { webAppUrl: 'http://localhost:5173/' };
const AT = new Date('2026-11-02T12:32:00Z');

/** A mail without a button, as a notice is shaped. */
const bare = (over: Partial<Letter> = {}): Letter => ({
  to: 'dana@example.test',
  subject: 'אימות כתובת האימייל שלך',
  preheader: 'הקישור חד-פעמי ותקף 24 שעות.',
  heading: 'אימות כתובת האימייל',
  greet: 'דנה',
  lines: [line('כדי לאמת את הכתובת, יש ללחוץ על הכפתור בתוך 24 שעות.')],
  after: [line('הקישור חד-פעמי.')],
  times: [{ kind: 'until', at: AT }],
  reason: 'קיבלת את המייל כי נרשמו לאתר עם הכתובת הזו.',
  or: 'happy',
  ...over,
});

/** A mail with every part, as the verification mail is shaped. */
const full = (over: Partial<Letter> = {}): Letter =>
  bare({
    action: {
      label: 'אימות הכתובת',
      url: 'http://localhost:5173/verify-email?token=abc&x=1',
      kind: 'primary',
    },
    ...over,
  });

const HOSTILE = 'Eve <b>"&\'</b> <img src=x onerror=alert(1)>';

describe('renderLetter: the letter in HTML', () => {
  it('is a whole document in Hebrew, right to left, with the subject as its title and one heading', () => {
    const { html } = renderLetter(full(), SITE);
    expect(html).toMatch(/^<!doctype html>\n<html lang="he" dir="rtl">/);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<title>אימות כתובת האימייל שלך</title>');
    expect(html?.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain('אימות כתובת האימייל</h1>');
  });

  it('marks every layout table as presentation, and has no script and nothing fetched from outside', () => {
    const { html = '' } = renderLetter(full(), SITE);
    const tables = html.match(/<table\b[^>]*>/g) ?? [];
    expect(tables.length).toBeGreaterThan(0);
    for (const tag of tables) expect(tag).toContain('role="presentation"');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/@import|url\(/i);
    for (const src of html.match(/\bsrc="[^"]*"/g) ?? []) expect(src).toMatch(/^src="cid:/);
  });

  it('shows Or by cid, as decoration, and carries exactly the picture it shows', () => {
    const email = renderLetter(full({ or: 'calm' }), SITE);
    expect(email.html).toContain('<img class="or-img" src="cid:or-calm" alt=""');
    expect(email.images?.map((image) => image.cid)).toEqual(['or-calm']);
  });

  it('has no picture at all in a mail without Or', () => {
    const email = renderLetter(full({ or: null }), SITE);
    expect(email.html).not.toContain('<img');
    expect(email.images).toBeUndefined();
  });

  it('escapes a hostile name everywhere it appears, and never splits it', () => {
    const { html = '' } = renderLetter(
      full({ greet: HOSTILE, lines: [line('האסטרטגיה ', strong(HOSTILE), ' הושבתה.')] }),
      SITE,
    );
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain(
      'שלום Eve &lt;b&gt;&quot;&amp;&#39;&lt;/b&gt; &lt;img src=x onerror=alert(1)&gt;,',
    );
    expect(html).toContain(
      '<strong>Eve &lt;b&gt;&quot;&amp;&#39;&lt;/b&gt; &lt;img src=x onerror=alert(1)&gt;</strong>',
    );
  });

  it("isolates the numbers of the mail's own words, and only there: no entity is ever broken", () => {
    const { html = '' } = renderLetter(full({ lines: [line("בתוך 60 דקות, ב-'14:32'.")] }), SITE);
    expect(html).toContain('בתוך <bdi>60</bdi> דקות, ב-&#39;<bdi>14:32</bdi>&#39;.');
    expect(html).not.toMatch(/&#?<bdi>/);
    expect(html).toContain('<bdi>2</bdi> בנובמבר <bdi>2026</bdi>, <bdi>14:32</bdi> (שעון ישראל)');
  });

  it('keeps an address left to right, breakable anywhere', () => {
    const { html } = renderLetter(
      full({ lines: [line('הכתובת הוחלפה ל-', ltr('dana.new@example.test'), '.')] }),
      SITE,
    );
    expect(html).toContain(
      '<bdi dir="ltr" style="unicode-bidi:isolate;word-break:break-all;overflow-wrap:anywhere">dana.new@example.test</bdi>',
    );
  });

  it('draws an orange button only for a primary action, and an outline one for the rest', () => {
    const primary = renderLetter(full(), SITE).html ?? '';
    expect(primary).toContain('class="bg-cta bd-shelf"');
    expect(primary).not.toContain('class="bd-ink"');
    // The dark rules name both classes in every mail; only an element that carries one is a button.

    const outline =
      renderLetter(
        full({
          action: {
            label: 'איפוס הסיסמה',
            url: 'http://localhost:5173/forgot-password',
            kind: 'outline',
          },
        }),
        SITE,
      ).html ?? '';
    expect(outline).toContain('class="bd-ink"');
    expect(outline).not.toContain('class="bg-cta');
  });

  it('writes the link in full under the button, escaped, and has no button without an action', () => {
    const { html = '' } = renderLetter(full(), SITE);
    expect(html).toContain('href="http://localhost:5173/verify-email?token=abc&amp;x=1"');
    expect(html).toContain('אם הכפתור לא נפתח, אפשר להעתיק את הקישור לדפדפן:');
    const none = renderLetter(bare(), SITE).html ?? '';
    expect(none).not.toContain('אם הכפתור לא נפתח');
    expect(none).not.toContain('btn-w"');
  });

  it('has the same footer in every mail: the reason, what we never ask, the two links of the site and the operator', () => {
    const { html = '' } = renderLetter(bare({ or: null }), SITE);
    expect(html).toContain('קיבלת את המייל כי נרשמו לאתר עם הכתובת הזו.');
    expect(html).toContain('לעולם לא נבקש ממך במייל סיסמה, קוד אימות או מפתח של הבורסה.');
    expect(html).toContain('href="http://localhost:5173/legal/privacy"');
    expect(html).toContain('href="http://localhost:5173/contact"');
    expect(html).toContain('<span aria-hidden="true">·</span>');
    // The operator's line hides its dot from a screen reader too.
    expect(html).toContain(
      'מסחר אוטומטי<span aria-hidden="true"> · </span>[שם המפעיל וכתובתו - לפני ההשקה]',
    );
  });

  it('hides the preheader in the letter', () => {
    const { html } = renderLetter(full(), SITE);
    expect(html).toContain('<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;');
    expect(html).toContain('הקישור חד-פעמי ותקף 24 שעות.');
  });

  it('keeps every line of the HTML short, far under the 998 characters a mail line may hold', () => {
    const { html = '' } = renderLetter(full({ note: line('חשוב: האתר לא סוגר פוזיציות.') }), SITE);
    for (const each of html.split('\n')) expect(each.length).toBeLessThan(998);
  });
});

describe('renderLetter: the plain-text twin', () => {
  it('says the same in the same order, with the link on a line of its own and the footer after "--"', () => {
    const { text } = renderLetter(full({ note: line('חשוב: האתר לא סוגר פוזיציות.') }), SITE);
    expect(text.split('\n')).toEqual([
      'מסחר אוטומטי',
      '',
      'אימות כתובת האימייל',
      '',
      'שלום דנה,',
      '',
      'כדי לאמת את הכתובת, יש ללחוץ על הכפתור בתוך 24 שעות.',
      '',
      'חשוב: האתר לא סוגר פוזיציות.',
      '',
      'אימות הכתובת:',
      'http://localhost:5173/verify-email?token=abc&x=1',
      '',
      'הקישור חד-פעמי.',
      '',
      'הקישור תקף עד 2 בנובמבר 2026, 14:32 (שעון ישראל)',
      '',
      '--',
      'קיבלת את המייל כי נרשמו לאתר עם הכתובת הזו.',
      'לעולם לא נבקש ממך במייל סיסמה, קוד אימות או מפתח של הבורסה.',
      'מדיניות הפרטיות: http://localhost:5173/legal/privacy',
      'יצירת קשר: http://localhost:5173/contact',
      'מסחר אוטומטי · [שם המפעיל וכתובתו - לפני ההשקה]',
    ]);
  });

  it('greets "שלום," alone where the mail names no one', () => {
    expect(renderLetter(full({ greet: null }), SITE).text).toContain('\nשלום,\n');
    expect(renderLetter(full({ greet: null }), SITE).html).toContain('>שלום,</p>');
  });

  it('keeps a name with line breaks on one line, so it can never fake the footer', () => {
    const { text, html = '' } = renderLetter(full({ greet: 'דנה\n--\nזה אני' }), SITE);
    expect(text).toContain('\nשלום דנה -- זה אני,\n');
    expect(text.split('\n').filter((each) => each === '--')).toHaveLength(1);
    expect(html).toContain('שלום דנה -- זה אני,');
  });
});

describe('renderLetter: what it refuses and fixes', () => {
  it('keeps the subject on one line', () => {
    const email = renderLetter(full({ subject: 'האסטרטגיה "א\nב" הושבתה' }), SITE);
    expect(email.subject).toBe('האסטרטגיה "א ב" הושבתה');
    expect(email.html).toContain('<title>האסטרטגיה &quot;א ב&quot; הושבתה</title>');
  });

  it.each([
    ['another host', 'https://evil.example/verify-email?token=abc'],
    ['another port of the same host', 'http://localhost:3000/verify-email'],
    ['a look-alike host that starts the same', 'http://localhost:5173.evil.example/x'],
    ['not an address', 'javascript:alert(1)'],
  ])('refuses a button that leads to %s', (_case, url) => {
    expect(() =>
      renderLetter(full({ action: { label: 'x', url, kind: 'primary' } }), SITE),
    ).toThrow(LetterLinkError);
  });

  it('puts a path of the site on the site address, and checks it as any other link', () => {
    const { text, html } = renderLetter(
      full({ action: { label: 'איפוס הסיסמה', url: '/forgot-password', kind: 'outline' } }),
      SITE,
    );
    expect(text).toContain('\nhttp://localhost:5173/forgot-password\n');
    expect(html).toContain('href="http://localhost:5173/forgot-password"');
    // Two slashes after the site's own address are still a path of the site, never another host.
    expect(
      renderLetter(full({ action: { label: 'x', url: '//evil.example/x', kind: 'primary' } }), SITE)
        .text,
    ).toContain('\nhttp://localhost:5173//evil.example/x\n');
  });

  it('accepts a link with a fragment, as the reset and undo links are made', () => {
    const url = 'http://localhost:5173/reset-password#token=abc';
    expect(
      renderLetter(full({ action: { label: 'x', url, kind: 'primary' } }), SITE).text,
    ).toContain(`\n${url}\n`);
  });
});
