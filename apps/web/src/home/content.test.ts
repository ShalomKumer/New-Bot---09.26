import { describe, expect, it } from 'vitest';
import { HELP_NOTICE } from '../help/content.js';
import { SERVICE_NOTICE } from '../notice.js';
import { ASKS_FOR_SECRET, PRICE_WORDS, PROMISES } from '../test/words.js';
import { MODE_WORDS } from '../lib/bots/modeWords.js';
import {
  HOME_BAR_SECTIONS,
  HOME_BAR_WORDS,
  HOME_BOARD,
  HOME_FACTS,
  HOME_HEADINGS,
  HOME_HELP_LINKS,
  HOME_HELP_TEXT,
  HOME_LEAD,
  HOME_NOTICE,
  HOME_PENDING_LINK,
  HOME_PENDING_NOTICE,
  HOME_SECTION_IDS,
  HOME_STEPS,
  homeBoardLabel,
} from './content.js';

const allText = (): string[] => [
  ...(HOME_NOTICE === null ? [] : [HOME_NOTICE]),
  HOME_LEAD,
  ...HOME_STEPS.flatMap((step) => [step.title, step.text]),
  ...HOME_FACTS.flatMap((fact) => [fact.title, fact.text]),
  ...Object.values(HOME_HEADINGS),
  ...Object.values(HOME_BAR_WORDS),
  HOME_BOARD.strategy.title,
  HOME_BOARD.strategy.text,
  HOME_BOARD.signal,
  HOME_BOARD.note,
  ...HOME_BOARD.targets.flatMap((target) => [target.title, target.text, target.short]),
  homeBoardLabel('X'),
  ...Object.values(HOME_HELP_LINKS),
  HOME_HELP_TEXT,
  HOME_PENDING_NOTICE,
  HOME_PENDING_LINK,
];

/** The title and the text of one fact, together. */
const factText = (id: string): string => {
  const fact = HOME_FACTS.find((entry) => entry.id === id);
  return fact === undefined ? '' : `${fact.title} ${fact.text}`;
};

describe('the home page text', () => {
  it('has exactly three steps and some facts, each with a title and a text', () => {
    expect(HOME_STEPS).toHaveLength(3);
    expect(HOME_FACTS.length).toBeGreaterThan(0);
    for (const entry of [...HOME_STEPS, ...HOME_FACTS]) {
      expect(entry.title.trim(), entry.id).not.toBe('');
      expect(entry.text.trim(), entry.id).not.toBe('');
    }
  });

  it('gives every step and every fact an id of its own', () => {
    const steps = HOME_STEPS.map((step) => step.id);
    const facts = HOME_FACTS.map((fact) => fact.id);
    expect(new Set(steps).size).toBe(steps.length);
    expect(new Set(facts).size).toBe(facts.length);
  });

  it('gives every section an id of its own, and the bar links only to sections that have a heading', () => {
    const ids = Object.values(HOME_SECTION_IDS);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(HOME_SECTION_IDS)).toEqual(Object.keys(HOME_HEADINGS));
    for (const section of HOME_BAR_SECTIONS) expect(HOME_HEADINGS[section]).toBeTruthy();
    // The bar leads to what comes before the last section, which is the help card at the foot of the page.
    expect(HOME_BAR_SECTIONS).not.toContain('help');
  });

  it('draws four bots on the board, each with its own id, and the manual one in the site’s own words for the mode', () => {
    const ids = HOME_BOARD.targets.map((target) => target.id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    const manual = HOME_BOARD.targets.find((target) => target.id === 'manual');
    expect(manual?.title).toContain(MODE_WORDS.manual);
    expect(manual?.short).toBe(MODE_WORDS.manual);
    expect(manual?.text).toContain('הצעה');
    for (const target of HOME_BOARD.targets) expect(target.short.length).toBeLessThanOrEqual(12);
  });

  it('names no exchange in the board’s own words: the exchanges come from the list of those wired up (H1)', () => {
    const words = [
      ...allText().filter((text) => text !== homeBoardLabel('X')),
      homeBoardLabel(''),
    ].join(' ');
    expect(words).not.toMatch(/binance|bybit|kraken|coinbase|kucoin|crypto.com|interactive/i);
    expect(homeBoardLabel('Binance')).toContain('Binance');
  });

  it('promises no profit, no safety and no figure that could be taken for a result', () => {
    for (const text of allText()) expect(text).not.toMatch(PROMISES);
  });

  it('holds no digit at all, so no number can be read as a result or a price', () => {
    for (const text of allText()) expect(text).not.toMatch(/\d/);
  });

  it('names no price and does not say free: free or paid is not decided', () => {
    for (const text of allText()) expect(text).not.toMatch(PRICE_WORDS);
  });

  it('asks nobody for a password, a code or a key', () => {
    for (const text of allText()) expect(text).not.toMatch(ASKS_FOR_SECRET);
  });

  it('says the money stays with the person and that a key that can withdraw is refused', () => {
    expect(factText('money')).toContain('אינו מחזיק את הכסף');
    expect(factText('money')).toContain('מפתח שמאפשר משיכה נדחה ולא נשמר');
  });

  it('tells how to stop when the site is down, and says closing positions is done at the exchange only', () => {
    expect(factText('stop')).toContain('מפתח ה-API');
    expect(factText('stop')).toContain('בבורסה בלבד');
    // The site never closes positions or cancels orders: nothing here may claim it does.
    for (const text of allText())
      expect(text).not.toMatch(/(האתר|אנחנו|אנו) (סוגר|סוגרים|מבטל|מבטלים)/);
  });

  it('says it is not advice and that there is no commitment to a result', () => {
    expect(factText('advice')).toContain('אינו נותן ייעוץ השקעות');
    expect(factText('result')).toContain('אין התחייבות לתוצאה');
  });

  it('puts no ceiling on the loss: with leverage it can exceed the deposit, as the risk disclosure says', () => {
    expect(factText('result')).not.toMatch(/עד אובדן כל הסכום/);
    expect(factText('result')).toContain('עלול לעלות על הסכום שהפקדתם');
  });

  it('is told to a person with documents to accept without claiming they were updated, and names what stays open', () => {
    expect(HOME_PENDING_NOTICE).toContain('שעוד לא אישרתם');
    expect(HOME_PENDING_NOTICE).toContain('לנהל את החשבון');
  });

  it('shares its notice, and its switch, with the help page', () => {
    expect(HOME_NOTICE).toBe(HELP_NOTICE);
  });

  it('says what is meant to happen, not that it happens: the engine does not trade yet', () => {
    expect(HOME_LEAD).toContain('אמור');
    expect(HOME_STEPS.find((step) => step.id === 'signals')?.text).toContain('אמור');
  });

  it('follows the one switch of the service notice, and a notice that is on still says the site is being built and claims nothing about real money', () => {
    expect(HOME_NOTICE).toBe(SERVICE_NOTICE);
    expect(HOME_NOTICE === null || HOME_NOTICE.includes('בבנייה')).toBe(true);
    // Whether the site trades with real money is the server's switch, which a static page cannot know (iron rule H1).
    expect(HOME_NOTICE === null || !HOME_NOTICE.includes('כסף אמיתי')).toBe(true);
  });
});
