import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { line } from '../../../platform/mail/letter/runs.js';
import type { Problem } from '../watch/problem.types.js';
import {
  endedAfterOf,
  endedSentenceOf,
  endedSubjectOf,
  isSecurityAlarm,
  sentenceOf,
  startedAfterOf,
  startedSubjectOf,
} from './problem-words.js';

/** Who the mail goes to: an active admin. */
export interface OpsRecipient {
  readonly email: string;
  readonly displayName: string;
}

const REASON = 'קיבלת את ההודעה כי החשבון שלך הוא חשבון מנהל באתר.';

/**
 * To every active admin when a problem starts (row 25 of `docs/design/emails.md`). No button and no Or: a mail that something broke. A
 * security alarm (the admin's looks at people) says so in its subject and its line after, and keeps the heading and the rest.
 */
export const problemStartedLetter = (admin: OpsRecipient, problem: Problem, at: Date): Letter => {
  const sentence = sentenceOf(problem);
  return {
    to: admin.email,
    subject: startedSubjectOf(problem),
    preheader: sentence,
    heading: 'זוהתה תקלה',
    greet: admin.displayName,
    lines: [line(sentence)],
    after: [line(startedAfterOf(problem))],
    times: [{ kind: 'done', verb: 'זוהתה', at }],
    reason: REASON,
    or: null,
  };
};

/**
 * To every active admin when it ends (row 26). It carries Or with the calm face (the owner's decision of 2026-12-10, a change of the
 * table of `docs/design/emails.md` only): the news is that things are back to normal, so the face is the calm one and never the
 * happy one, which is the welcome's. The mail that a problem began (row 25) stays without Or. No button. The end of a security alarm has
 * no Or either (it is about the operator's data) and no line about orders.
 */
export const problemEndedLetter = (admin: OpsRecipient, problem: Problem, at: Date): Letter => {
  const after = endedAfterOf(problem);
  return {
    to: admin.email,
    subject: endedSubjectOf(problem),
    preheader: endedSentenceOf(problem),
    heading: 'התקלה נגמרה',
    greet: admin.displayName,
    lines: [line(endedSentenceOf(problem))],
    ...(after === null ? {} : { after: [line(after)] }),
    times: [{ kind: 'done', verb: 'נגמרה', at }],
    reason: REASON,
    or: isSecurityAlarm(problem) ? null : 'calm',
  };
};
