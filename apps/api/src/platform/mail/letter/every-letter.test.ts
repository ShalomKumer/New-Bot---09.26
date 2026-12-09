import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG_SITE, everyLetter, ORDINARY, type CatalogEntry } from '../../../test/letters.js';
import { NEVER_ASKED, OPERATOR_LINE } from './letter-words.js';
import { renderLetter } from './render-letter.js';

/**
 * The twenty-seven mails of the site against `docs/design/emails.md`: its table (Or, the button, the time) and its rules 29 to 33.
 * A new mail, or a mail that leaves the letter, fails here.
 */
const SITE = { webAppUrl: CATALOG_SITE };

/** The code's subjects, unchanged by the design (`docs/design/emails.md`, "The nineteen"). */
const SUBJECTS: Readonly<Record<number, string>> = {
  1: 'אימות כתובת האימייל שלך',
  2: 'איפוס הסיסמה שלך',
  3: 'כניסה לחשבון שלך',
  4: 'פתיחת חשבון בכתובת הזו',
  5: 'אישור החלפת כתובת האימייל',
  6: 'כתובת האימייל של החשבון שלך הוחלפה',
  7: 'החלפת כתובת האימייל בחשבון בוטלה',
  8: 'הסיסמה שלך שונתה',
  9: 'נוספה סיסמה לחשבון שלך',
  10: 'התחילו להגדיר אימות דו-שלבי בחשבון שלך',
  11: 'האימות הדו-שלבי הופעל',
  12: 'האימות הדו-שלבי כובה',
  13: 'נעשה שימוש בקוד גיבוי בחשבון שלך',
  14: 'נוצר סט חדש של קודי גיבוי',
  15: 'הורדת עותק של המידע האישי שלך',
  16: 'אישור מחיקת החשבון',
  17: 'החשבון נמחק',
  18: 'האסטרטגיה "מומנטום ביטקוין 4 שעות" הושבתה על ידי מנהל',
  19: 'האסטרטגיה "מומנטום ביטקוין 4 שעות" חזרה לפעילות',
  20: 'התראה מ-TradingView נדחתה: "מומנטום ביטקוין 4 שעות"',
  21: 'הבוט על "מומנטום ביטקוין 4 שעות" הופסק בגלל המפתח של תת-החשבון',
  22: 'הקנייה של הבוט על "מומנטום ביטקוין 4 שעות" לא בוצעה: אין מספיק דולרים',
  23: 'פקודה של הבוט על "מומנטום ביטקוין 4 שעות" מחכה להחלטה שלך',
  24: 'פקודה של הבוט על "מומנטום ביטקוין 4 שעות" אולי בוצעה: כדאי לבדוק בבורסה',
  25: 'תקלה באתר: הפקודות לא מתקדמות',
  26: 'התקלה נגמרה: הפקודות לא מתקדמות',
  27: 'פנייה חדשה מחכה לתשובה',
};

/** The table's button labels: a verb that names the act. */
const LABELS: Readonly<Record<number, string>> = {
  1: 'אימות הכתובת',
  2: 'איפוס הסיסמה',
  3: 'לדף הכניסה',
  4: 'פתיחת חשבון',
  5: 'אישור החלפת הכתובת',
  6: 'זו לא הייתי אני: החזרת הכתובת',
  8: 'איפוס הסיסמה',
  9: 'איפוס הסיסמה',
  12: 'איפוס הסיסמה',
  15: 'הורדת המידע שלי',
  16: 'המשך למחיקת החשבון',
  18: 'לצפייה בבוטים שלי',
  19: 'להפעלת הבוט מחדש',
  20: 'לצפייה ביומן האבטחה',
  21: 'לצפייה בבוטים שלי',
  22: 'לצפייה בבוט',
  23: 'לצפייה בבוט',
  24: 'לצפייה בבוט',
  27: 'לתיבת הפניות',
};

/** A countdown is "remaining" with a number and a unit of time; "נשארו 7 קודי גיבוי" and "בתוך 60 דקות" are not (rule 32). */
const COUNTDOWN = /(נותרו|נשארו|עוד)\s+\d+\s+(שניות|דקות|דקה|שעות|שעה|ימים|יום)/;

/** What a reader sees of the HTML: no head, no hidden preheader, no tags, the entities read back. */
const visibleWords = (html: string): string =>
  html
    .replace(/<head>[\s\S]*?<\/head>/, '')
    .replace(/<div style="display:none[\s\S]*?<\/div>/, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&zwnj;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const rendered = (entry: CatalogEntry) => ({ entry, email: renderLetter(entry.letter, SITE) });

describe('the twenty-seven mails, as the table of docs/design/emails.md has them', () => {
  const all = everyLetter().map(rendered);

  it('are twenty-seven, one per row, with one happy Or, thirteen calm and thirteen without', () => {
    expect(all.map(({ entry }) => entry.row)).toEqual(
      Array.from({ length: 27 }, (_, at) => at + 1),
    );
    const faces = all.map(({ entry }) => entry.or);
    expect(faces.filter((face) => face === 'happy')).toHaveLength(1);
    expect(faces.filter((face) => face === 'calm')).toHaveLength(13);
    expect(faces.filter((face) => face === null)).toHaveLength(13);
  });

  describe.each(all)('row $entry.row: $entry.name', ({ entry, email }) => {
    const html = email.html ?? '';
    const lines = email.text.split('\n');

    it("keeps the code's subject", () => {
      expect(email.subject).toBe(SUBJECTS[entry.row]);
    });

    it('is a document in Hebrew, right to left, titled by its subject, with one heading (rule 33)', () => {
      expect(html.startsWith('<!doctype html>\n<html lang="he" dir="rtl">')).toBe(true);
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).toContain('<title>');
      for (const table of html.match(/<table\b[^>]*>/g) ?? []) {
        expect(table).toContain('role="presentation"');
      }
    });

    it('loads nothing from outside and runs nothing (rule 30)', () => {
      expect(html).not.toMatch(/<script|<link\b|<iframe|<object|@import|url\(/i);
      for (const src of html.match(/\bsrc="[^"]*"/g) ?? []) expect(src).toMatch(/^src="cid:/);
      for (const href of html.match(/\bhref="[^"]*"/g) ?? []) {
        expect(href.startsWith(`href="${CATALOG_SITE}/`)).toBe(true);
      }
    });

    it("shows Or's face of the table - or no picture at all - by cid, as decoration (rule 29)", () => {
      const images = html.match(/<img\b[^>]*>/g) ?? [];
      if (entry.or === null) {
        expect(images).toHaveLength(0);
        expect(email.images).toBeUndefined();
      } else {
        expect(images).toHaveLength(1);
        expect(images[0]).toContain(`src="cid:or-${entry.or}"`);
        expect(images[0]).toContain('alt=""');
        expect(email.images?.map((image) => image.cid)).toEqual([`or-${entry.or}`]);
      }
    });

    it('has the button of the table: orange only where it asks for a step, at most one (rule 31)', () => {
      const orange = html.match(/class="bg-cta/g) ?? [];
      const outline = html.match(/class="bd-ink"/g) ?? [];
      expect(orange).toHaveLength(entry.button === 'primary' ? 1 : 0);
      expect(outline).toHaveLength(entry.button === 'outline' ? 1 : 0);
      if (entry.button === null) {
        expect(entry.letter.action).toBeUndefined();
      } else {
        expect(entry.letter.action?.label).toBe(LABELS[entry.row]);
        expect(lines).toContain(`${LABELS[entry.row] ?? ''}:`);
      }
    });

    it('says when in absolute Israel time, never a countdown (rule 32)', () => {
      const times = lines.filter((each) => each.endsWith('(שעון ישראל)'));
      expect(times.length).toBeGreaterThan(0);
      expect(times.some((each) => each.startsWith('הקישור תקף עד '))).toBe(entry.linkDies);
      expect(email.text).not.toMatch(COUNTDOWN);
      expect(visibleWords(html)).not.toMatch(COUNTDOWN);
    });

    it('ends with the same footer as every mail (rule 33)', () => {
      expect(lines.filter((each) => each === '--')).toHaveLength(1);
      const footer = lines.slice(lines.indexOf('--') + 1);
      expect(footer).toEqual([
        entry.letter.reason,
        NEVER_ASKED,
        `מדיניות הפרטיות: ${CATALOG_SITE}/legal/privacy`,
        `יצירת קשר: ${CATALOG_SITE}/contact`,
        OPERATOR_LINE,
      ]);
      expect(html).toContain(`href="${CATALOG_SITE}/legal/privacy"`);
      expect(html).toContain(`href="${CATALOG_SITE}/contact"`);
    });

    it('says the same words in the same order in its plain-text twin, with the same link', () => {
      const seen = visibleWords(html);
      let from = 0;
      for (const each of lines) {
        if (each === '' || each === '--' || each.includes('http') || each.endsWith(':')) continue;
        const words = each.replace(/\s+/g, ' ');
        const at = seen.indexOf(words, from);
        expect(at, `"${words}" in the HTML, in order`).toBeGreaterThanOrEqual(0);
        from = at + words.length;
      }
      const action = entry.letter.action;
      if (action !== undefined) {
        const url = action.url.startsWith('/') ? `${CATALOG_SITE}${action.url}` : action.url;
        expect(lines).toContain(url);
        expect(html).toContain(`href="${url.replace(/&/g, '&amp;')}"`);
      }
    });

    it('keeps the plain text plain and short: no markup, no line of signs, no line over 400', () => {
      expect(email.text).not.toMatch(/<[a-z!/]/i);
      for (const each of lines) {
        expect(each.length).toBeLessThanOrEqual(400);
        expect(each).not.toMatch(/^[-=_*~#]{3,}$/);
      }
    });
  });
});

describe('the mails that must name no one', () => {
  it('greet with "שלום," alone and carry no name: the new address, the claim, the data, the deletion', () => {
    for (const { entry, email } of everyLetter().map(rendered)) {
      if (![4, 5, 15, 16, 17].includes(entry.row)) continue;
      expect(entry.letter.greet).toBeNull();
      expect(email.text).not.toContain(ORDINARY.name);
      expect(email.html).not.toContain(ORDINARY.name);
    }
  });
});

describe('the mails with what people and the operator typed', () => {
  const hostile = everyLetter({
    name: 'Eve <b>"&\'</b>\n-- <img src=x onerror=alert(1)>',
    newAddress: 'dana.cohen-levi.a.very.long.address.for.testing@subdomain.example-company.test',
    oldAddress: 'dana@example.test',
    strategy: '<b>Evil</b>\r\nBcc: victim@example.com',
  }).map(rendered);

  it('never turn a name into markup, a header line or a line of the plain text', () => {
    for (const { email } of hostile) {
      expect(email.html).not.toContain('<b>');
      expect(email.html).not.toContain('<img src=x');
      expect(email.subject).not.toMatch(/[\r\n]/);
      expect(email.text.split('\n').filter((each) => each === '--')).toHaveLength(1);
    }
  });

  it('keep a long address left to right, breakable anywhere', () => {
    const changed = hostile.find(({ entry }) => entry.row === 6)?.email.html ?? '';
    expect(changed).toContain(
      'overflow-wrap:anywhere">dana.cohen-levi.a.very.long.address.for.testing@subdomain.example-company.test</bdi>',
    );
  });
});

describe('no mail can skip the letter', () => {
  /** Every source file of the modules, tests aside. */
  const sources = (
    readdirSync(new URL('../../../modules/', import.meta.url), { recursive: true }) as string[]
  )
    .filter((path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
    .map((path) => ({
      path,
      text: readFileSync(
        new URL(`../../../modules/${path.replace(/\\/g, '/')}`, import.meta.url),
        'utf8',
      ),
    }));

  it('finds the modules', () => {
    expect(sources.length).toBeGreaterThan(50);
  });

  it('has no module that builds a raw mail or its HTML: only the letter mailer sends', () => {
    const raw = sources.filter(({ text }) =>
      /platform\/mail\/(mailer|escape-html)\.js'/.test(text),
    );
    expect(raw.map(({ path }) => path)).toEqual([]);
  });
});
