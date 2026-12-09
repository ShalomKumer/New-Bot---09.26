import { Types, type QueryFilter } from 'mongoose';
import { isNewToPerson, type ContactTopic, type ThreadAuthor } from '@app/shared';
import { NotFoundError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import { CURSOR_PATTERN } from '../../admin-audit/admin-audit.schemas.js';
import { createAuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../../auth/auth.service.js';
import {
  ContactMessageModel,
  lastMessageAtOf,
  type ContactMessage,
  type MessageState,
} from '../contact-message.model.js';
import { ContactReplyModel } from '../contact-reply.model.js';
import type { SupportNotifier } from '../notify/support-notifier.js';
import { lastRepliesOf } from './last-replies.js';
import { writePersonReply, type PersonReplyResult } from './person-reply.js';
import { PERSON_REPLY_PROJECTION, PERSON_THREAD_PROJECTION } from './threads.projection.js';
import { THREADS_PAGE_SIZE, type ListThreadsQuery } from './threads.schemas.js';

/** The order of the person's list, and of the index it is read through: the latest message first, the id breaking a tie. */
export const THREAD_SORT = { activityAt: -1, _id: -1 } as const;

/** One message of a conversation as the person sees it: who wrote it in words, what, and when. */
export interface ThreadEntry {
  readonly by: ThreadAuthor;
  readonly text: string;
  readonly at: string;
}

/** One row of the person's list ("הפניות שלי"). */
export interface PersonThreadRow {
  readonly id: string;
  readonly topic: ContactTopic;
  /** When the first message was written. */
  readonly at: string;
  /** When the last message was written. */
  readonly lastAt: string;
  /** Who wrote the last message, and its whole text. */
  readonly lastBy: ThreadAuthor;
  readonly last: string;
  readonly state: MessageState;
  /** The support's last answer came after the person last opened the conversation. */
  readonly newToPerson: boolean;
}

export interface PersonThreadsPage {
  readonly threads: readonly PersonThreadRow[];
  /** The cursor of the next page, or `null` on the last. */
  readonly nextCursor: string | null;
}

/** One conversation, all of it, in the order it was written: the first message, then each reply. */
export interface PersonThread {
  readonly id: string;
  readonly topic: ContactTopic;
  readonly at: string;
  readonly lastAt: string;
  readonly state: MessageState;
  readonly newToPerson: boolean;
  readonly messages: readonly ThreadEntry[];
}

export interface ThreadsService {
  list(userId: string, query: ListThreadsQuery): Promise<PersonThreadsPage>;
  /** One of the person's own conversations; another's is "not found", like one that does not exist. */
  one(userId: string, id: string): Promise<PersonThread>;
  reply(userId: string, id: string, text: string, meta: RequestMeta): Promise<PersonReplyResult>;
  /** The person saw the conversation up to `shownUpTo` (the time of its last message on their page): no answer until then is new. */
  markRead(userId: string, id: string, shownUpTo: Date): Promise<void>;
  /** How many conversations have an answer the person has not opened yet: the sign on the link in the bar. */
  newCount(userId: string): Promise<number>;
}

export interface ThreadsDependencies {
  readonly logger: Logger;
  /** Tells the admins that a conversation waits for the support again; never rejects. */
  readonly notifier: SupportNotifier;
  /** Replaceable in a test; the real clock otherwise. */
  readonly now?: () => Date;
}

/** The lean row the projection reads. */
type ThreadRow = Pick<
  ContactMessage,
  'topic' | 'message' | 'state' | 'activityAt' | 'lastReplyBy' | 'readAt' | 'createdAt'
> & { readonly _id: Types.ObjectId };

/** What the filter asks of the database: the person's own conversations, after the cursor when there is one. */
export const threadsFilterOf = (
  owner: Types.ObjectId,
  query: ListThreadsQuery,
): QueryFilter<ContactMessage> => {
  const place = query.cursor === undefined ? null : CURSOR_PATTERN.exec(query.cursor);
  if (place === null) return { userId: owner };
  const time = new Date(Number(place[1]));
  return {
    userId: owner,
    $or: [
      { activityAt: { $lt: time } },
      { activityAt: time, _id: { $lt: new Types.ObjectId(place[2]) } },
    ],
  };
};

/** Whether the support's last answer is new to the person, from the row's own facts. */
const newToPersonOf = (row: ThreadRow): boolean =>
  isNewToPerson({
    lastReplyBy: row.lastReplyBy ?? null,
    activityAt: lastMessageAtOf(row),
    readAt: row.readAt ?? null,
  });

/** Builds the person's side of the conversation: their own conversations only, an allowlisted answer, nothing of the operator. */
export const createThreadsService = ({
  logger,
  notifier,
  now = () => new Date(),
}: ThreadsDependencies): ThreadsService => {
  const audit = createAuditService(logger);

  return {
    /** One page of the person's conversations, the latest message first, each with its last message in full. */
    async list(userId, query) {
      const owner = new Types.ObjectId(userId);
      // One more than a page, to know whether there is a next one.
      const found = (await ContactMessageModel.find(threadsFilterOf(owner, query))
        .select(PERSON_THREAD_PROJECTION)
        .sort(THREAD_SORT)
        .limit(THREADS_PAGE_SIZE + 1)
        .lean()) as ThreadRow[];
      const page = found.slice(0, THREADS_PAGE_SIZE);
      const last = page.at(-1);
      const lastReplies = await lastRepliesOf(page.map((row) => row._id));

      return {
        threads: page.map((row): PersonThreadRow => {
          const reply = lastReplies.get(row._id.toString());
          return {
            id: row._id.toString(),
            topic: row.topic,
            at: row.createdAt.toISOString(),
            lastAt: lastMessageAtOf(row).toISOString(),
            lastBy: reply?.author ?? 'person',
            last: reply?.text ?? row.message,
            state: row.state,
            newToPerson: newToPersonOf(row),
          };
        }),
        nextCursor:
          found.length > THREADS_PAGE_SIZE && last !== undefined
            ? `${String(lastMessageAtOf(last).getTime())}_${last._id.toString()}`
            : null,
      };
    },

    /** The whole conversation: the first message is the person's, then every reply in the order it was written. */
    async one(userId, id) {
      const row = (await ContactMessageModel.findOne({
        _id: new Types.ObjectId(id),
        userId: new Types.ObjectId(userId),
      })
        .select(PERSON_THREAD_PROJECTION)
        .lean()) as ThreadRow | null;
      if (row === null) throw new NotFoundError();
      const replies = await ContactReplyModel.find({ messageId: row._id })
        .select(PERSON_REPLY_PROJECTION)
        .sort({ createdAt: 1, _id: 1 })
        .lean();

      return {
        id: row._id.toString(),
        topic: row.topic,
        at: row.createdAt.toISOString(),
        lastAt: lastMessageAtOf(row).toISOString(),
        state: row.state,
        newToPerson: newToPersonOf(row),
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

    /** The person's next line: `person-reply.ts`. */
    reply: (userId, id, text, meta) =>
      writePersonReply({ audit, notifier, now }, userId, id, text, meta),

    /**
     * Read up to what the page showed - never later than now, so a time in the future cannot hide the answers still to come. It never
     * moves back either: a page drawn earlier, read later, leaves what a newer one marked. Someone else's conversation is "not found".
     */
    async markRead(userId, id, shownUpTo) {
      const upTo = new Date(Math.min(shownUpTo.getTime(), now().getTime()));
      const result = await ContactMessageModel.updateOne(
        { _id: new Types.ObjectId(id), userId: new Types.ObjectId(userId) },
        [{ $set: { readAt: { $max: ['$readAt', upTo] } } }],
        { updatePipeline: true },
      );
      if (result.matchedCount === 0) throw new NotFoundError();
    },

    /** The conversations whose last message is the support's and came after the person last opened them. A count, nothing else. */
    async newCount(userId) {
      return ContactMessageModel.countDocuments({
        userId: new Types.ObjectId(userId),
        lastReplyBy: 'support',
        $or: [{ readAt: { $exists: false } }, { $expr: { $lt: ['$readAt', '$activityAt'] } }],
      });
    },
  };
};
