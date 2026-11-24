import {
  failureKindSchema,
  orderSkipReasonSchema,
  orderStatusSchema,
  proposalStateSchema,
} from '@app/shared';
import { describe, expect, it } from 'vitest';
import {
  FAILURE_KIND_WORDS,
  LAST_STATE_WORDS,
  ORDER_STATUS_WORDS,
  SKIP_REASON_WORDS,
  orderOutcomeWords,
  waitingSignWords,
} from './proposalWords.js';

describe('the words about a proposal and its order', () => {
  it('has words for every state, status, reason and kind the shared lists name, none empty', () => {
    for (const state of proposalStateSchema.options) {
      expect(LAST_STATE_WORDS[state].length, state).toBeGreaterThan(0);
    }
    for (const status of orderStatusSchema.options) {
      expect(ORDER_STATUS_WORDS[status].length, status).toBeGreaterThan(0);
    }
    for (const reason of orderSkipReasonSchema.options) {
      expect(SKIP_REASON_WORDS[reason].length, reason).toBeGreaterThan(0);
    }
    for (const kind of failureKindSchema.options) {
      expect(FAILURE_KIND_WORDS[kind].length, kind).toBeGreaterThan(0);
    }
  });

  it('never says "no trade" about an order that may have been sent', () => {
    const words = orderOutcomeWords({ status: 'unconfirmed', skipReason: null, failureKind: null });

    expect(words).toMatch(/ייתכן שנשלחה/);
    expect(words).toMatch(/בדקו/);
    expect(words).not.toMatch(/לא נשלח|בוטל/);
  });

  it('says an order that has not been sent yet is waiting to be sent, not sent', () => {
    expect(orderOutcomeWords({ status: 'pending', skipReason: null, failureKind: null })).toBe(
      'הפקודה ממתינה לשליחה לבורסה',
    );
  });

  it('adds the closed reason to a skipped order and the kind to a failed or rejected one', () => {
    expect(
      orderOutcomeWords({ status: 'skipped', skipReason: 'stale', failureKind: null }),
    ).toContain(SKIP_REASON_WORDS.stale);
    expect(
      orderOutcomeWords({
        status: 'failed',
        skipReason: null,
        failureKind: 'insufficient_balance',
      }),
    ).toContain(FAILURE_KIND_WORDS.insufficient_balance);
    expect(
      orderOutcomeWords({ status: 'rejected', skipReason: null, failureKind: 'permission_denied' }),
    ).toContain(FAILURE_KIND_WORDS.permission_denied);
  });

  it('does not make up a reason for a skipped or failed order that has none', () => {
    expect(orderOutcomeWords({ status: 'skipped', skipReason: null, failureKind: null })).toBe(
      ORDER_STATUS_WORDS.skipped,
    );
    expect(orderOutcomeWords({ status: 'failed', skipReason: null, failureKind: null })).toBe(
      ORDER_STATUS_WORDS.failed,
    );
  });

  it('says one proposal in words, and the number for several', () => {
    expect(waitingSignWords(1)).toBe('הצעה אחת ממתינה לאישורכם');
    expect(waitingSignWords(3)).toBe('3 הצעות ממתינות לאישורכם');
  });
});
