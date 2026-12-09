import { Types } from 'mongoose';
import { looksLikeSecret } from '@app/shared';
import { NotFoundError } from '../../platform/http/errors.js';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ContactMessageModel } from '../contact/contact-message.model.js';
import { ContactReplyModel } from '../contact/contact-reply.model.js';
import { MessageLooksLikeSecretError } from '../contact/contact.service.js';
import type { ThreadEntry } from '../contact/threads/threads.service.js';
import { WAITING_FILTER } from '../contact/waiting-filter.js';
import { UserModel } from '../users/user.model.js';
import { NoThreadError, ReplyNotRecordedError, ThreadClosedError } from './admin-thread.errors.js';
import {
  adminRowOf,
  MESSAGE_PROJECTION,
  sendersOf,
  type AdminMessageRow,
  type MessageRowOfDb,
} from './admin-messages.service.js';

/**
 * The ONLY fields of a reply that leave for the operator: who wrote it in words, what, and when. Not `operatorId`: which operator
 * answered is the security log's, in this window as in the person's (`docs/design/support-thread.md`, decision 5).
 */
export const SUPPORT_REPLY_PROJECTION = 'author text createdAt';

/** One message of the inbox with its whole conversation, the first message first. */
export interface AdminThread extends AdminMessageRow {
  readonly messages: readonly ThreadEntry[];
}

/** What the operator is told after the reply is stored: the line as it is now in the conversation. */
export interface SupportReplyResult {
  readonly message: ThreadEntry;
  readonly state: 'open';
}

export interface AdminThreadService {
  /** One message with its conversation; the look is recorded before the answer. */
  thread(adminId: string, id: string, meta: RequestMeta): Promise<AdminThread>;
  /** The support's answer, recorded BEFORE it is stored: a reply that cannot be recorded is not sent. */
  reply(adminId: string, id: string, text: string, meta: RequestMeta): Promise<SupportReplyResult>;
  /** How many open messages wait for the support (the person wrote last): the sign on the link in the bar. */
  waitingCount(): Promise<number>;
}

export interface AdminThreadDependencies {
  readonly logger: Logger;
}

/** Builds the operator's side of the conversation: an allowlisted thread, and a reply that is recorded before it exists. */
export const createAdminThreadService = ({
  logger,
}: AdminThreadDependencies): AdminThreadService => {
  const audit = createAuditService(logger);

  return {
    /** The message as the inbox shows it, then every reply in the order it was written. */
    async thread(adminId, id, meta) {
      const row = (await ContactMessageModel.findById(new Types.ObjectId(id))
        .select(MESSAGE_PROJECTION)
        .lean()) as MessageRowOfDb | null;
      if (row === null) throw new NotFoundError();
      const replies = await ContactReplyModel.find({ messageId: row._id })
        .select(SUPPORT_REPLY_PROJECTION)
        .sort({ createdAt: 1, _id: 1 })
        .lean();
      const senderOf = await sendersOf([row]);

      // Written BEFORE the answer, and awaited, like every look at what people wrote: a look that cannot be recorded does not happen.
      await audit.recordStrict({
        action: 'admin.message_view',
        actorUserId: adminId,
        targetType: 'contact_message',
        targetId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { replies: replies.length },
      });

      return {
        ...adminRowOf(row, senderOf),
        messages: [
          { by: 'person', text: row.message, at: row.createdAt.toISOString() },
          ...replies.map((reply): ThreadEntry => ({
            by: reply.author,
            text: reply.text,
            at: reply.createdAt.toISOString(),
          })),
        ],
      };
    },

    /**
     * The support's answer. Refused before anything is written when it holds a key, when the message is not there, has no conversation
     * (a visitor's) or is handled. Then the record, BEFORE the reply exists; then the reply; then one atomic write that only an open
     * message of an account passes - so a "handled" pressed in between leaves no reply behind.
     */
    async reply(adminId, id, text, meta) {
      if (looksLikeSecret(text)) throw new MessageLooksLikeSecretError();
      const messageId = new Types.ObjectId(id);
      const message = await ContactMessageModel.findById(messageId).select('userId state').lean();
      if (message === null) throw new NotFoundError();
      const owner = message.userId;
      if (owner === undefined || owner === null) throw new NoThreadError();
      if (message.state === 'handled') throw new ThreadClosedError();

      // Written before the reply exists, and awaited: the log says the operator answered, with the message as its target. If the
      // record fails nothing is stored and the page keeps the text; if a later step fails the log holds an attempt - never the reverse.
      try {
        await audit.recordStrict({
          action: 'admin.message_replied',
          actorUserId: adminId,
          targetType: 'contact_message',
          targetId: id,
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      } catch (error) {
        logger.error({ err: error }, 'The support reply could not be recorded, so it was not sent');
        throw new ReplyNotRecordedError();
      }

      const created = await ContactReplyModel.create({
        messageId,
        userId: owner,
        author: 'support',
        text,
        operatorId: new Types.ObjectId(adminId),
      });
      const at = created.createdAt;

      // The time only moves forward: when a later message of the person was applied first, this answer changes neither the time nor
      // who wrote last (the author is decided in its own stage, against the time as it was).
      const moved = await ContactMessageModel.findOneAndUpdate(
        { _id: messageId, userId: owner, state: 'open' },
        [
          {
            $set: {
              lastReplyBy: { $cond: [{ $gte: [at, '$activityAt'] }, 'support', '$lastReplyBy'] },
            },
          },
          { $set: { activityAt: { $max: ['$activityAt', at] } } },
        ],
        { updatePipeline: true },
      )
        .select('_id')
        .lean();
      if (moved === null) {
        await ContactReplyModel.deleteOne({ _id: created._id });
        // Handled in between, or gone with its account: say which.
        if ((await ContactMessageModel.exists({ _id: messageId })) === null)
          throw new NotFoundError();
        throw new ThreadClosedError();
      }
      // The deletion of the account sweeps what exists when it runs: an answer written into a conversation whose account is closing
      // is taken back, so no text is left for an account that is gone.
      if ((await UserModel.exists({ _id: owner, status: { $ne: 'closing' } })) === null) {
        await ContactReplyModel.deleteOne({ _id: created._id });
        throw new NoThreadError();
      }

      return { message: { by: 'support', text, at: at.toISOString() }, state: 'open' };
    },

    /** Open messages whose last word is not the support's: an account's turn-taking and a visitor's waiting message alike. A count only. */
    async waitingCount() {
      return ContactMessageModel.countDocuments(WAITING_FILTER);
    },
  };
};
