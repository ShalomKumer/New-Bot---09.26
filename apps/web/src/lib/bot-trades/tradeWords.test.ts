import { orderStatusSchema, type FailureKind, type OrderSkipReason } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { PROMISES } from '../../test/words.js';
import { FAILURE_KIND_WORDS, SKIP_REASON_WORDS } from '../bots/proposalWords.js';
import * as words from './tradeWords.js';

const STATUSES = orderStatusSchema.options;
const FAILURE_KINDS = Object.keys(FAILURE_KIND_WORDS) as FailureKind[];
const SKIP_REASONS = Object.keys(SKIP_REASON_WORDS) as OrderSkipReason[];

/** A gain, a loss or a result: nothing on the list of trades says one (H1). */
const GAIN_OR_LOSS = /אחוז|רווח|הרוויח|מרוויח|תשואה|הפסד|הפסיד|מפסיד/;

describe('the words of a bot trades list', () => {
  const notes = STATUSES.flatMap((status) => [
    words.tradeStatusNote({ status, skipReason: null, failureKind: null }),
    ...FAILURE_KINDS.map((failureKind) =>
      words.tradeStatusNote({ status, skipReason: null, failureKind }),
    ),
    ...SKIP_REASONS.map((skipReason) =>
      words.tradeStatusNote({ status, skipReason, failureKind: null }),
    ),
  ]);
  const sentences = [
    ...Object.values(words).flatMap((value) => (typeof value === 'string' ? [value] : [])),
    ...Object.values(words.TRADE_STATUS_FLAG),
    words.shownTrades(1),
    words.shownTrades(20),
    ...notes.filter((note): note is string => note !== null),
  ];

  it('has sentences to scan', () => {
    expect(sentences.length).toBeGreaterThan(30);
  });

  it('claims no percent, no gain, no loss and no promise: the rows are facts only (H1)', () => {
    for (const sentence of sentences) {
      expect(sentence).not.toContain('%');
      expect(sentence).not.toMatch(GAIN_OR_LOSS);
      expect(sentence).not.toMatch(PROMISES);
    }
  });

  it('has a flag for every state of an order, and every flag is different', () => {
    expect(Object.keys(words.TRADE_STATUS_FLAG).sort()).toEqual([...STATUSES].sort());
    const flags = Object.values(words.TRADE_STATUS_FLAG);
    expect(new Set(flags).size).toBe(flags.length);
  });

  it('never says that an order of unknown outcome failed or did not happen: it may have traded (ADR-9)', () => {
    const unconfirmed = [
      words.TRADE_STATUS_FLAG.unconfirmed,
      words.tradeStatusNote({ status: 'unconfirmed', skipReason: null, failureKind: null }) ?? '',
    ];
    for (const sentence of unconfirmed) {
      expect(sentence).not.toMatch(/נכשל|בוטל|לא נשלח/);
    }
    expect(words.TRADE_STATUS_FLAG.unconfirmed).toMatch(/לא ידוע/);
    expect(
      words.tradeStatusNote({ status: 'unconfirmed', skipReason: null, failureKind: null }),
    ).toMatch(/ייתכן שנשלחה/);
  });

  it('says why an order ended by its closed reason, and has words for every one', () => {
    for (const failureKind of FAILURE_KINDS) {
      for (const status of ['failed', 'rejected'] as const) {
        expect(words.tradeStatusNote({ status, skipReason: null, failureKind })).toContain(
          FAILURE_KIND_WORDS[failureKind],
        );
      }
    }
    for (const skipReason of SKIP_REASONS) {
      expect(words.tradeStatusNote({ status: 'skipped', skipReason, failureKind: null })).toContain(
        SKIP_REASON_WORDS[skipReason],
      );
    }
  });

  it('says nothing under a filled order, and what the figures are under a part fill', () => {
    expect(
      words.tradeStatusNote({ status: 'filled', skipReason: null, failureKind: null }),
    ).toBeNull();
    expect(
      words.tradeStatusNote({ status: 'partially_filled', skipReason: null, failureKind: null }),
    ).toBe(words.PARTIAL_FILL_NOTE);
  });

  it('says on the section, in every state, what a row is and that the closed result is another thing', () => {
    expect(words.TRADES_FACTS).toMatch(/פקודה אחת/);
    expect(words.TRADES_FACTS).toMatch(/כפי שהבורסה דיווחה/);
    expect(words.TRADES_FACTS).toMatch(/מחושבת בנפרד/);
    expect(words.TRADES_FACTS).toMatch(/אינה סכום של השורות/);
  });

  it('says the figures are before commissions and rounded for display only, and the price is not rounded', () => {
    expect(words.TRADES_AMOUNTS_NOTE).toMatch(/לפני עמלות/);
    expect(words.TRADES_AMOUNTS_NOTE).toMatch(/מעוגלים לתצוגה בלבד/);
    expect(words.TRADES_AMOUNTS_NOTE).toMatch(/בלי עיגול/);
  });

  it('counts the rows shown in the singular and the plural', () => {
    expect(words.shownTrades(1)).toBe('מוצגת פקודה אחת');
    expect(words.shownTrades(20)).toBe('מוצגות 20 פקודות');
  });
});
