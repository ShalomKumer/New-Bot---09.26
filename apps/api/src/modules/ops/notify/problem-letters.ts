import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { line } from '../../../platform/mail/letter/runs.js';
import type { Problem } from '../watch/problem.types.js';
import { sentenceOf, titleOf } from './problem-words.js';

/** Who the mail goes to: an active admin. */
export interface OpsRecipient {
  readonly email: string;
  readonly displayName: string;
}

const REASON = 'קיבלת את ההודעה כי החשבון שלך הוא חשבון מנהל באתר.';

/** To every active admin when a problem starts (row 25 of `docs/design/emails.md`). No button and no Or: a mail that something broke. */
export const problemStartedLetter = (admin: OpsRecipient, problem: Problem, at: Date): Letter => {
  const sentence = sentenceOf(problem);
  return {
    to: admin.email,
    subject: `תקלה באתר: ${titleOf(problem)}`,
    preheader: sentence,
    heading: 'זוהתה תקלה',
    greet: admin.displayName,
    lines: [line(sentence)],
    after: [line('מייל נוסף יישלח כשהתקלה תיגמר.')],
    times: [{ kind: 'done', verb: 'זוהתה', at }],
    reason: REASON,
    or: null,
  };
};

/**
 * To every active admin when it ends (row 26). It carries Or with the calm face (the owner's decision of 2026-12-10, a change of the
 * table of `docs/design/emails.md` only): the news is that things are back to normal, so the face is the calm one and never the
 * happy one, which is the welcome's. The mail that a problem began (row 25) stays without Or. No button.
 */
export const problemEndedLetter = (admin: OpsRecipient, problem: Problem, at: Date): Letter => ({
  to: admin.email,
  subject: `התקלה נגמרה: ${titleOf(problem)}`,
  preheader: 'המצב חזר לתקינות.',
  heading: 'התקלה נגמרה',
  greet: admin.displayName,
  lines: [line('המצב חזר לתקינות.')],
  after: [line('אם התקלה נגעה בפקודות, כדאי לבדוק בבורסה מה קרה בזמן הזה.')],
  times: [{ kind: 'done', verb: 'נגמרה', at }],
  reason: REASON,
  or: 'calm',
});
