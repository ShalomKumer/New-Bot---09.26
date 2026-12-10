import { describe, expect, it } from 'vitest';
import { SERVICE_NOTICE } from '../notice.js';
import { ASKS_FOR_SECRET, PRICE_WORDS, PROMISES } from '../test/words.js';
import { HELP_GROUPS, HELP_ITEMS, HELP_NOTICE, HELP_SERIOUS_IDS, HELP_STOP } from './content.js';

const allText = (): string[] => [
  ...HELP_GROUPS.map((group) => group.heading),
  ...HELP_ITEMS.flatMap((item) => [
    item.question,
    ...item.answer,
    ...(item.links ?? []).map((link) => link.label),
  ]),
];

/** The fifteen questions of the page as they were before the stop answer left its group: none may be lost, none may be said twice. */
const ALL_FIFTEEN = [
  'what',
  'money',
  'result',
  'advice',
  'connect',
  'permission',
  'stop',
  'stop-now',
  'verify-mail',
  'forgot',
  'two-factor-lost',
  'locked',
  'manage',
  'delete',
  'data',
];

/** The pages of this site that exist and are open to read from the help page. */
const PAGES = [
  '/strategies',
  '/bots',
  '/account',
  '/forgot-password',
  '/contact',
  '/legal/terms',
  '/legal/privacy',
  '/legal/risk',
];

describe('the help text', () => {
  it('has groups and questions, each with an answer', () => {
    expect(HELP_GROUPS.length).toBeGreaterThan(0);
    for (const group of HELP_GROUPS) {
      expect(group.items.length, group.id).toBeGreaterThan(0);
      for (const item of group.items) {
        expect(item.question.trim(), item.id).not.toBe('');
        expect(item.answer.length, item.id).toBeGreaterThan(0);
        for (const paragraph of item.answer) expect(paragraph.trim(), item.id).not.toBe('');
      }
    }
  });

  it('gives every group and every question an id of its own', () => {
    const groups = HELP_GROUPS.map((group) => group.id);
    const items = HELP_ITEMS.map((item) => item.id);
    expect(new Set(groups).size).toBe(groups.length);
    expect(new Set(items).size).toBe(items.length);
  });

  it('links only to pages of the site', () => {
    for (const item of HELP_ITEMS) {
      for (const link of item.links ?? []) {
        // The query of a link (the tab of the account page) is not part of the page it points at.
        expect(PAGES, `${item.id}: ${link.to}`).toContain(link.to.split('?')[0]);
        expect(link.label.trim(), `${item.id}: ${link.to}`).not.toBe('');
      }
    }
  });

  it('has the stop answer on its own, first, and in none of the groups: none of the fifteen is lost and none is said twice', () => {
    expect(HELP_ITEMS[0]).toBe(HELP_STOP);
    expect(HELP_STOP.id).toBe('stop-now');
    for (const group of HELP_GROUPS) {
      expect(group.items.map((item) => item.id)).not.toContain('stop-now');
    }
    expect(HELP_ITEMS.map((item) => item.id).sort()).toEqual([...ALL_FIFTEEN].sort());
  });

  it('counts the questions of each group, without the stop answer: 4, 3, 6 and 1', () => {
    expect(HELP_GROUPS.map((group) => [group.id, group.items.length])).toEqual([
      ['how', 4],
      ['bots', 3],
      ['account', 6],
      ['privacy', 1],
    ]);
  });

  it('marks as serious an answer that exists, and only the one about gains and risk', () => {
    expect([...HELP_SERIOUS_IDS]).toEqual(['result']);
    for (const id of HELP_SERIOUS_IDS) expect(HELP_ITEMS.map((item) => item.id)).toContain(id);
  });

  it('promises no profit, no safety and no figure that could be taken for a result', () => {
    for (const text of allText()) expect(text).not.toMatch(PROMISES);
  });

  it('names no price and does not say free: free or paid is not decided', () => {
    for (const text of allText()) expect(text).not.toMatch(PRICE_WORDS);
  });

  it('puts no ceiling on the loss: with leverage it can exceed the deposit, as the risk disclosure says', () => {
    for (const text of allText()) expect(text).not.toMatch(/עד אובדן כל הסכום/);
  });

  it('says there is no commitment to a result, and points to the risk disclosure, where it talks about gains', () => {
    const result = HELP_ITEMS.find((item) => item.id === 'result');
    expect(result?.answer.join(' ')).toContain('אין לנו כל התחייבות לתוצאה');
    expect(result?.links?.map((link) => link.to)).toContain('/legal/risk');
  });

  it('says it is not advice, and that the site does not hold the money', () => {
    const items = HELP_ITEMS;
    expect(items.find((item) => item.id === 'advice')?.answer.join(' ')).toContain(
      'אינו נותן ייעוץ השקעות',
    );
    expect(items.find((item) => item.id === 'money')?.answer.join(' ')).toContain('לא.');
  });

  it('tells how to stop a bot even when the site is down, and does not claim the site closes positions', () => {
    const items = HELP_ITEMS;
    expect(items.find((item) => item.id === 'stop-now')?.answer.join(' ')).toContain('מפתח ה-API');
    for (const id of ['stop', 'delete']) {
      expect(items.find((item) => item.id === id)?.answer.join(' ')).toMatch(/אינ[וה] (סוגר|מבטל)/);
    }
  });

  it('asks nobody for a password, a code or a key', () => {
    for (const text of allText()) expect(text).not.toMatch(ASKS_FOR_SECRET);
  });

  it('follows the one switch of the service notice, and a notice that is on still says the site is being built', () => {
    expect(HELP_NOTICE).toBe(SERVICE_NOTICE);
    expect(HELP_NOTICE === null || HELP_NOTICE.includes('בבנייה')).toBe(true);
  });
});
