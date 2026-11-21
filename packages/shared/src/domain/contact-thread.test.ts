import { describe, expect, it } from 'vitest';
import { isNewToPerson, personThreadFlag, supportThreadFlag } from './contact-thread.js';

const T1 = '2026-11-20T10:00:00.000Z';
const T2 = '2026-11-20T11:00:00.000Z';
const T3 = '2026-11-20T12:00:00.000Z';

describe('isNewToPerson', () => {
  it('is the support’s last answer that came after the person last opened the conversation', () => {
    expect(isNewToPerson({ lastReplyBy: 'support', activityAt: T2, readAt: null })).toBe(true);
    expect(isNewToPerson({ lastReplyBy: 'support', activityAt: T2, readAt: T1 })).toBe(true);
    expect(isNewToPerson({ lastReplyBy: 'support', activityAt: T2, readAt: T2 })).toBe(false);
    expect(isNewToPerson({ lastReplyBy: 'support', activityAt: T2, readAt: T3 })).toBe(false);
  });

  it('is never the person’s own line, or a first message with no answer', () => {
    expect(isNewToPerson({ lastReplyBy: 'person', activityAt: T2, readAt: null })).toBe(false);
    expect(isNewToPerson({ lastReplyBy: null, activityAt: T2, readAt: null })).toBe(false);
  });

  it('reads dates as well as text', () => {
    expect(
      isNewToPerson({ lastReplyBy: 'support', activityAt: new Date(T2), readAt: new Date(T1) }),
    ).toBe(true);
  });
});

describe('personThreadFlag - the truth table of the person’s list', () => {
  it.each([
    // state, last reply by, new to the person -> the flag
    ['open', null, false, 'waiting'],
    ['open', 'person', false, 'waiting'],
    ['open', 'support', true, 'new_reply'],
    ['open', 'support', false, 'answered'],
    ['handled', null, false, 'closed'],
    ['handled', 'person', false, 'closed'],
    ['handled', 'support', false, 'closed'],
    // An answer not read yet is said even when the conversation was closed after it.
    ['handled', 'support', true, 'new_reply'],
  ] as const)('%s, last by %s, new %s -> %s', (state, lastReplyBy, newToPerson, flag) => {
    expect(personThreadFlag({ state, lastReplyBy, newToPerson })).toBe(flag);
  });
});

describe('supportThreadFlag - the truth table of the inbox', () => {
  it('is the person’s turn after the support wrote, and the support’s after the person did', () => {
    expect(
      supportThreadFlag({ state: 'open', lastReplyBy: null, activityAt: T1, reopenedAt: null }),
    ).toBe('waiting_for_support');
    expect(
      supportThreadFlag({ state: 'open', lastReplyBy: 'person', activityAt: T2, reopenedAt: null }),
    ).toBe('waiting_for_support');
    expect(
      supportThreadFlag({
        state: 'open',
        lastReplyBy: 'support',
        activityAt: T2,
        reopenedAt: null,
      }),
    ).toBe('waiting_for_person');
  });

  it('says "reopened" while the message that opened it again is the last one, and not after', () => {
    // The person wrote into a handled conversation at T2.
    expect(
      supportThreadFlag({ state: 'open', lastReplyBy: 'person', activityAt: T2, reopenedAt: T2 }),
    ).toBe('reopened');
    // The support answered it at T3.
    expect(
      supportThreadFlag({
        state: 'open',
        lastReplyBy: 'support',
        activityAt: T3,
        reopenedAt: T2,
      }),
    ).toBe('waiting_for_person');
    // Then the person wrote again: an ordinary turn of the support, not "reopened".
    expect(
      supportThreadFlag({ state: 'open', lastReplyBy: 'person', activityAt: T3, reopenedAt: T2 }),
    ).toBe('waiting_for_support');
  });

  it('says "handled" for a handled conversation, whoever wrote last', () => {
    for (const lastReplyBy of [null, 'person', 'support'] as const) {
      expect(
        supportThreadFlag({ state: 'handled', lastReplyBy, activityAt: T2, reopenedAt: T1 }),
      ).toBe('handled');
    }
  });
});
