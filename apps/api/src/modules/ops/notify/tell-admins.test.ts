import { describe, expect, it, vi } from 'vitest';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../../test/helpers.js';
import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { plainOf } from '../../../platform/mail/letter/runs.js';
import { UserModel } from '../../users/user.model.js';
import type { Problem } from '../watch/problem.types.js';
import { problemEndedLetter, problemStartedLetter } from './problem-letters.js';
import { createTellAdmins } from './tell-admins.js';

useMemoryMongo();

const logger = createTestLogger(createTestEnv());
const AT = new Date('2027-01-01T10:00:00Z');
const ENGINE: Problem = { kind: 'loop_silent', loop: 'engine' };

const person = (name: string, overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email: `${name}@example.test`,
    displayName: name,
    role: 'admin',
    status: 'active',
    emailVerified: true,
    googleId: `google-${name}`,
    ...overrides,
  });

/** A mailer that keeps what it was given and fails for the addresses named. */
const mailer = (...failing: string[]) => {
  const sent: Letter[] = [];
  return {
    sent,
    send: (letter: Letter) => {
      if (failing.includes(letter.to)) return Promise.reject(new Error(`no ${letter.to}`));
      sent.push(letter);
      return Promise.resolve();
    },
  };
};

describe('telling the admins', () => {
  it('mails every active, verified admin and nobody else', async () => {
    await person('first');
    await person('second');
    await person('person', { role: 'user' });
    await person('suspended', { status: 'suspended' });
    await person('unverified', { emailVerified: false });
    const mail = mailer();

    const left = await createTellAdmins({ mailer: mail, logger })(ENGINE, 'started', AT);

    expect(left).toBe(true);
    expect(mail.sent.map((letter) => letter.to).sort()).toEqual([
      'first@example.test',
      'second@example.test',
    ]);
  });

  it('counts as told when one mail left, so a bad address does not mail the others again', async () => {
    await person('first');
    await person('second');
    const mail = mailer('first@example.test');

    expect(await createTellAdmins({ mailer: mail, logger })(ENGINE, 'started', AT)).toBe(true);
  });

  it('is not told when every mail failed, or when there is no admin', async () => {
    const mail = mailer('only@example.test');
    expect(await createTellAdmins({ mailer: mail, logger })(ENGINE, 'started', AT)).toBe(false);

    await person('only');
    expect(await createTellAdmins({ mailer: mail, logger })(ENGINE, 'started', AT)).toBe(false);
  });

  it('logs the name of a failure and never an address', async () => {
    await person('only');
    const logged = vi.spyOn(logger, 'error');

    await createTellAdmins({ mailer: mailer('only@example.test'), logger })(ENGINE, 'ended', AT);

    expect(JSON.stringify(logged.mock.calls)).not.toContain('@');
    logged.mockRestore();
  });
});

describe('the two letters', () => {
  const admin = { email: 'admin@example.test', displayName: 'מנהל' };

  it.each<[Problem, string, string]>([
    [ENGINE, 'הפקודות לא מתקדמות', 'התהליך ששולח את הפקודות לבורסה לא סיים סבב יותר מ-5 דקות.'],
    [
      { kind: 'loop_silent', loop: 'account_monitor' },
      'בדיקת המפתחות נעצרה',
      'בדיקת מפתחות הבורסה לא סיימה סבב יותר מ-15 דקות.',
    ],
    [
      { kind: 'loop_silent', loop: 'balance' },
      'קריאת היתרות נעצרה',
      'קריאת היתרות לא סיימה סבב יותר מ-15 דקות.',
    ],
    [
      { kind: 'loop_silent', loop: 'mail' },
      'שליחת המיילים נעצרה',
      'תור המיילים לא סיים סבב יותר מ-15 דקות.',
    ],
    [
      { kind: 'signals_stuck', count: 3 },
      'איתותים מחכים לטיפול',
      'איתותים שהגיעו לפני יותר מ-5 דקות עדיין לא טופלו: 3',
    ],
    [
      { kind: 'mails_given_up', count: 2 },
      'מיילים לא נשלחו',
      'ביממה האחרונה האתר ויתר על מיילים ולא שלח אותם: 2',
    ],
    [
      { kind: 'market_down', exchange: 'binance', network: 'testnet' },
      'בורסה לא עונה',
      'הבורסה ביננס (רשת הניסיון) לא עונה יותר מ-30 דקות.',
    ],
  ])('say the approved words for %o', (problem, title, sentence) => {
    const started = problemStartedLetter(admin, problem, AT);
    expect(started.subject).toBe(`תקלה באתר: ${title}`);
    expect(started.lines.map(plainOf)).toEqual([sentence]);
    expect(problemEndedLetter(admin, problem, AT).subject).toBe(`התקלה נגמרה: ${title}`);
  });

  it('carry no button', () => {
    for (const build of [problemStartedLetter, problemEndedLetter]) {
      expect(build(admin, ENGINE, AT).action).toBeUndefined();
    }
  });

  // The owner, 2026-12-10: Or in the mail that says it is over - the calm face, never the happy one (the welcome's) - and none in
  // the mail that says it began.
  it('put Or, calm, in the mail that a problem is over, and no Or in the mail that it began', () => {
    expect(problemStartedLetter(admin, ENGINE, AT).or).toBeNull();
    expect(problemEndedLetter(admin, ENGINE, AT).or).toBe('calm');
  });
});
