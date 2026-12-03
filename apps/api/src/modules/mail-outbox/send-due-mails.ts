import type { Logger } from '../../platform/logger.js';
import type { LetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import { buildOutboxLetter } from './build-outbox-letter.js';
import { claimDueMail, type ClaimedMail } from './claim-due-mail.js';
import { MAILS_PER_TICK } from './outbox.constants.js';
import { MailOutboxModel } from './outbox.model.js';
import { isTooOld, retryDelayMs } from './retry-schedule.js';

export interface SendDueMailsDependencies {
  readonly mailer: LetterMailer;
  readonly logger: Logger;
  /** The site's own address, the one place a mail's link starts. */
  readonly webAppUrl: string;
  /** The clock; tests move it. */
  readonly now: () => Date;
  /** The most mails of one tick (`MAILS_PER_TICK`). */
  readonly limit?: number;
}

/** What one tick did. */
export interface SendTickResult {
  readonly sent: number;
  /** Failed and set for another try. */
  readonly retried: number;
  /** Too old, or out of reach for good: kept for a week, with the name of the failure. */
  readonly givenUp: number;
  /** Nobody to send it to any more: deleted. */
  readonly dropped: number;
}

/** Marks a mail as over (`sent` or `given_up`): the TTL counts from here. Only while it is still waiting, so a row moved by another worker is left alone. */
const finish = async (
  mail: ClaimedMail,
  status: 'sent' | 'given_up',
  at: Date,
  lastError?: string,
): Promise<void> => {
  await MailOutboxModel.updateOne(
    { _id: mail._id, status: 'queued' },
    {
      $set: { status, doneAt: at, ...(lastError !== undefined ? { lastError } : {}) },
      $unset: { leaseUntil: 1 },
    },
  );
};

/**
 * One tick of the outbox (docs/engine.md, ADR-8): takes the mails that are due, one at a time, builds each letter from the account as it is now and
 * sends it. A mail that leaves is marked `sent`; one whose person is gone is deleted at once (a row about a deleted account is not kept for a week); one
 * that fails is set for another try after a longer wait, and given up when the event is 24 hours old. Delivery is at least once: a worker that stops
 * after the provider took a mail sends it again when the lease ends. Never rejects for one mail's failure - the next mail still goes - and logs only the
 * kind of mail, the tries and the NAME of the error, never an address.
 */
export const sendDueMails = async ({
  mailer,
  logger,
  webAppUrl,
  now,
  limit = MAILS_PER_TICK,
}: SendDueMailsDependencies): Promise<SendTickResult> => {
  let sent = 0;
  let retried = 0;
  let givenUp = 0;
  let dropped = 0;

  for (let taken = 0; taken < limit; taken += 1) {
    const at = now();
    const mail = await claimDueMail(at);
    if (mail === null) break;

    if (isTooOld(mail.occurredAt, at)) {
      await finish(mail, 'given_up', at, mail.lastError ?? 'too_old');
      givenUp += 1;
      logger.warn({ kind: mail.kind, attempts: mail.attempts }, 'A mail was given up: too old');
      continue;
    }

    try {
      const letter = await buildOutboxLetter(mail, { webAppUrl });
      if (letter === null) {
        await MailOutboxModel.deleteOne({ _id: mail._id, status: 'queued' });
        dropped += 1;
        continue;
      }
      await mailer.send(letter);
      sent += 1;
      // The provider has the mail. A row that cannot be marked is not a failed send: its lease runs out and it goes again (at least once).
      try {
        await finish(mail, 'sent', now());
      } catch (error) {
        logger.error(
          { kind: mail.kind, error: error instanceof Error ? error.name : 'unknown' },
          'A mail was sent but its row could not be marked',
        );
      }
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown';
      const failedAt = now();
      try {
        if (isTooOld(mail.occurredAt, failedAt)) {
          await finish(mail, 'given_up', failedAt, name);
          givenUp += 1;
          logger.error(
            { kind: mail.kind, attempts: mail.attempts, error: name },
            'A mail was given up after its last try failed',
          );
          continue;
        }
        await MailOutboxModel.updateOne(
          { _id: mail._id, status: 'queued' },
          {
            $set: {
              nextAttemptAt: new Date(failedAt.getTime() + retryDelayMs(mail.attempts)),
              lastError: name,
            },
            $unset: { leaseUntil: 1 },
          },
        );
        retried += 1;
        logger.error(
          { kind: mail.kind, attempts: mail.attempts, error: name },
          'A mail could not be sent; it will be tried again',
        );
      } catch (writeError) {
        // The outcome could not be written: the lease runs out and the mail is tried again; the rest of the tick still goes.
        logger.error(
          {
            kind: mail.kind,
            error: writeError instanceof Error ? writeError.name : 'unknown',
          },
          'The outcome of a mail could not be recorded',
        );
      }
    }
  }

  return { sent, retried, givenUp, dropped };
};
