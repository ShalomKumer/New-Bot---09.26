import { Types } from 'mongoose';
import { looksLikeSecret } from '@app/shared';
import { AppError, NotFoundError, UnauthorizedError } from '../../../platform/http/errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../../auth/auth.service.js';
import { UserModel } from '../../users/user.model.js';
import { ContactMessageModel } from '../contact-message.model.js';
import { ContactReplyModel } from '../contact-reply.model.js';
import { MessageLooksLikeSecretError } from '../contact.service.js';
import type { SupportNotifier } from '../notify/support-notifier.js';
import type { ThreadEntry } from './threads.service.js';

/**
 * The most replies one account can write in its conversations in a day (the user's number, 2026-11-20), apart from the five new
 * messages a day. Counted like those: not atomic, so a burst at the same moment may leave a few above it, which is fine for what it
 * protects (`docs/admin.md`, "The conversation").
 */
export const MAX_REPLIES_PER_DAY = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The account wrote its replies of the day. A code of its own, apart from the limit per IP (`TOO_MANY_REQUESTS`): the reply box says
 * "the limit of today" and turns read-only, which a burst of requests on a shared address must not do.
 */
export class DailyReplyLimitError extends AppError {
  constructor() {
    super('Too many replies today - try again tomorrow', 429, 'CONTACT_DAILY_LIMIT');
  }
}

/** What the person is told after their reply is stored: the line as it is now in the conversation, and whether it opened it again. */
export interface PersonReplyResult {
  readonly message: ThreadEntry;
  readonly state: 'open';
  readonly reopened: boolean;
}

/**
 * The person's next line in their own conversation. A key-shaped text is refused before anything is read; another account's
 * conversation is "not found", like one that does not exist; a handled conversation is opened again (and loses the operator's mark).
 * The reply is stored first and the message moved after it, and both are taken back if the message or the account went in between.
 */
export const writePersonReply = async (
  deps: {
    readonly audit: AuditService;
    readonly notifier: SupportNotifier;
    readonly now: () => Date;
  },
  userId: string,
  id: string,
  text: string,
  meta: RequestMeta,
): Promise<PersonReplyResult> => {
  if (looksLikeSecret(text)) throw new MessageLooksLikeSecretError();
  const owner = new Types.ObjectId(userId);
  const messageId = new Types.ObjectId(id);

  // The owner is part of every query: someone else's conversation is not there, whatever its id.
  if ((await ContactMessageModel.exists({ _id: messageId, userId: owner })) === null) {
    throw new NotFoundError();
  }
  const since = new Date(deps.now().getTime() - DAY_MS);
  const today = await ContactReplyModel.countDocuments({
    userId: owner,
    author: 'person',
    createdAt: { $gte: since },
  });
  if (today >= MAX_REPLIES_PER_DAY) {
    throw new DailyReplyLimitError();
  }

  const created = await ContactReplyModel.create({
    messageId,
    userId: owner,
    author: 'person',
    text,
  });
  const at = created.createdAt;

  // One atomic write: the time of the last message is this reply's, the last word is the person's, and a handled conversation is
  // open again - without the operator's mark, which an open message never carries. `before` tells whether it was handled. The time
  // only moves forward: when a later reply was applied first (two writers at once), this one changes neither the time nor who wrote
  // last. The author is decided in its own stage, against the time as it was.
  const before = await ContactMessageModel.findOneAndUpdate(
    { _id: messageId, userId: owner },
    [
      {
        $set: {
          reopenedAt: { $cond: [{ $eq: ['$state', 'handled'] }, at, '$reopenedAt'] },
          lastReplyBy: { $cond: [{ $gte: [at, '$activityAt'] }, 'person', '$lastReplyBy'] },
        },
      },
      { $set: { state: 'open', activityAt: { $max: ['$activityAt', at] } } },
      { $unset: ['handledAt', 'handledBy'] },
    ],
    { updatePipeline: true, returnDocument: 'before' },
  )
    .select('state lastReplyBy')
    .lean();
  if (before === null) {
    // The message went between the two writes (the account was deleted): the reply goes too.
    await ContactReplyModel.deleteOne({ _id: created._id });
    throw new NotFoundError();
  }
  // The deletion of the account sweeps what exists when it runs: look again now that the reply exists, and take it back when the
  // owner is no longer active - free text is not left behind for an account that is gone (as `contact.service.ts` does).
  if ((await UserModel.exists({ _id: owner, status: 'active' })) === null) {
    await ContactReplyModel.deleteOne({ _id: created._id });
    throw new UnauthorizedError();
  }

  const reopened = before.state === 'handled';
  // The turn is the support's again - after its own answer, or a handled conversation opened again - so the admins are told. A second reply
  // in a row changes nobody's turn: the first already said that something waits. Only now, when the reply is certain to stay.
  if (reopened || before.lastReplyBy === 'support') await deps.notifier.waiting(at);
  // Which conversation and whether it opened it again - never the text: the log is kept for years.
  deps.audit.record({
    action: 'contact.reply_sent',
    actorUserId: owner,
    targetType: 'contact_message',
    targetId: id,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { reopened },
  });

  return { message: { by: 'person', text, at: at.toISOString() }, state: 'open', reopened };
};
