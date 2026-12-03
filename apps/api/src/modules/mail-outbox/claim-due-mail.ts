import type { Types } from 'mongoose';
import { MailOutboxModel, type MailOutbox } from './outbox.model.js';
import { MAIL_LEASE_MS } from './outbox.constants.js';

/** A mail a worker holds: its row, as it is after the claim (`attempts` already counts this try). */
export type ClaimedMail = MailOutbox & { _id: Types.ObjectId };

/**
 * Takes the mail that is due and waiting the longest - one atomic write, so two workers never take the same one - and holds it for
 * `MAIL_LEASE_MS`. The try is counted HERE, not after the send: a worker that dies in the middle of sending still used a try, so a mail that
 * kills its worker cannot be tried for ever. A mail whose lease ran out (the worker that held it died) is due again.
 */
export const claimDueMail = async (now: Date): Promise<ClaimedMail | null> =>
  MailOutboxModel.findOneAndUpdate(
    {
      status: 'queued',
      nextAttemptAt: { $lte: now },
      $or: [
        { leaseUntil: { $exists: false } },
        { leaseUntil: null },
        { leaseUntil: { $lte: now } },
      ],
    },
    { $set: { leaseUntil: new Date(now.getTime() + MAIL_LEASE_MS) }, $inc: { attempts: 1 } },
    { sort: { nextAttemptAt: 1 }, returnDocument: 'after', lean: true },
  );
