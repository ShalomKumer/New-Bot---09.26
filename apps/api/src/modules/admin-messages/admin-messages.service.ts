import { Types, type QueryFilter } from 'mongoose';
import type { ContactTopic, ThreadAuthor } from '@app/shared';
import { NotFoundError } from '../../platform/http/errors.js';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import {
  ContactMessageModel,
  type ContactMessage,
  type MessageState,
} from '../contact/contact-message.model.js';
import { UserModel } from '../users/user.model.js';
import { CURSOR_PATTERN } from '../admin-audit/admin-audit.schemas.js';
import { MESSAGES_PAGE_SIZE, type ListMessagesQuery } from './admin-messages.schemas.js';

/**
 * The order of the inbox, and of the index it is read through: the conversation with the latest message first, the id breaking a tie
 * - so a handled one that the person opened again comes back to the top. Paged with a keyset cursor on the same pair: a conversation
 * that gets a new message while the operator reads further down jumps above the cursor, and "load more" does not show it again until the
 * inbox is opened anew (`docs/admin.md`, "The inbox").
 */
export const MESSAGE_SORT = { activityAt: -1, _id: -1 } as const;

/**
 * The ONLY fields of a message that leave the database for the operator's window. Not `handledBy` (which
 * operator marked it is nobody's business but the log's), and not `readAt` (when the person read the answer is
 * theirs; the inbox needs whose turn it is, not that). Add a field only after reading `docs/admin.md`.
 */
export const MESSAGE_PROJECTION =
  'userId email topic message state handledAt createdAt activityAt lastReplyBy reopenedAt';

/**
 * The ONLY fields of an account read for the inbox: the address the sender writes from, and whether anybody
 * proved it. Each must be one the personal-data map allows to be given back (a test ties them).
 */
export const SENDER_PROJECTION = 'email emailVerified';

/** Who sent it. A visitor's address is only what was typed: the operator must not act on an account for it. */
export type MessageSender =
  | {
      readonly kind: 'account';
      readonly userId: string;
      /** `null` when the account no longer exists. */
      readonly email: string | null;
      readonly emailVerified: boolean | null;
    }
  | { readonly kind: 'visitor'; readonly email: string };

export interface AdminMessageRow {
  readonly id: string;
  readonly at: string;
  readonly topic: ContactTopic;
  readonly message: string;
  readonly state: MessageState;
  readonly handledAt: string | null;
  /** The time of the last message of the conversation (the first one's, when there is no reply). */
  readonly lastAt: string;
  /** Who wrote the last reply; `null` while the first message is the only one. */
  readonly lastReplyBy: ThreadAuthor | null;
  /** When a message of the person opened the conversation again, if it ever did. */
  readonly reopenedAt: string | null;
  readonly from: MessageSender;
}

export interface AdminMessagesPage {
  readonly messages: readonly AdminMessageRow[];
  /** The cursor of the next page, or `null` on the last. */
  readonly nextCursor: string | null;
}

export interface HandledMessage {
  readonly id: string;
  readonly state: 'handled';
  readonly handledAt: string;
}

export interface AdminMessagesService {
  list(adminId: string, query: ListMessagesQuery, meta: RequestMeta): Promise<AdminMessagesPage>;
  /** Marks one message handled. Marking one that is handled already changes nothing and is not an error. */
  markHandled(adminId: string, id: string, meta: RequestMeta): Promise<HandledMessage>;
}

export interface AdminMessagesDependencies {
  readonly logger: Logger;
  /** Replaceable in a test; the real clock otherwise. */
  readonly now?: () => Date;
}

/** What the filters ask of the database. Exported so a test can ask the database HOW it would answer (`explain`). */
export const filterOf = (query: ListMessagesQuery): QueryFilter<ContactMessage> => {
  const place = query.cursor === undefined ? null : CURSOR_PATTERN.exec(query.cursor);
  if (place === null) return { state: query.state };
  const time = new Date(Number(place[1]));
  return {
    state: query.state,
    $or: [
      { activityAt: { $lt: time } },
      { activityAt: time, _id: { $lt: new Types.ObjectId(place[2]) } },
    ],
  };
};

/** A message as the projection reads it. */
export type MessageRowOfDb = Pick<
  ContactMessage,
  | 'userId'
  | 'email'
  | 'topic'
  | 'message'
  | 'state'
  | 'handledAt'
  | 'createdAt'
  | 'activityAt'
  | 'lastReplyBy'
  | 'reopenedAt'
> & { readonly _id: Types.ObjectId };

/** An account a message came from, as `SENDER_PROJECTION` reads it. */
type SenderOfDb = {
  readonly _id: Types.ObjectId;
  readonly email: string;
  readonly emailVerified: boolean;
};

/** The time of the last message; a row from before the conversation existed has its own. */
export const lastAtOf = (row: Pick<MessageRowOfDb, 'activityAt' | 'createdAt'>): Date =>
  row.activityAt ?? row.createdAt;

/** The address of each account the rows were written from: one query, the two fields alone, keyed by the account's id. */
export const sendersOf = async (
  rows: readonly Pick<MessageRowOfDb, 'userId'>[],
): Promise<ReadonlyMap<string, SenderOfDb>> => {
  const ids = [...new Set(rows.flatMap((row) => (row.userId ? [row.userId.toString()] : [])))];
  if (ids.length === 0) return new Map();
  const senders = (await UserModel.find({ _id: { $in: ids.map((id) => new Types.ObjectId(id)) } })
    .select(SENDER_PROJECTION)
    .lean()) as SenderOfDb[];
  return new Map(senders.map((sender) => [sender._id.toString(), sender]));
};

/** The second layer of the allowlist: a row of the database turned into what the operator's window shows, field by field. */
export const adminRowOf = (
  row: MessageRowOfDb,
  senderOf: ReadonlyMap<string, SenderOfDb>,
): AdminMessageRow => {
  const userId = row.userId?.toString();
  const sender = userId === undefined ? undefined : senderOf.get(userId);
  return {
    id: row._id.toString(),
    at: row.createdAt.toISOString(),
    topic: row.topic,
    message: row.message,
    state: row.state,
    handledAt: row.handledAt?.toISOString() ?? null,
    lastAt: lastAtOf(row).toISOString(),
    lastReplyBy: row.lastReplyBy ?? null,
    reopenedAt: row.reopenedAt?.toISOString() ?? null,
    from:
      userId === undefined
        ? { kind: 'visitor', email: row.email ?? '' }
        : {
            kind: 'account',
            userId,
            email: sender?.email ?? null,
            emailVerified: sender?.emailVerified ?? null,
          },
  };
};

/** The page the database is asked for: the one query `list` runs, exported for the same reason. */
export const pageOf = (query: ListMessagesQuery) =>
  ContactMessageModel.find(filterOf(query))
    .select(MESSAGE_PROJECTION)
    .sort(MESSAGE_SORT)
    .limit(MESSAGES_PAGE_SIZE + 1);

/** Builds the operator's inbox of what people wrote from the contact page: an allowlisted answer, every look and the one write recorded first. */
export const createAdminMessagesService = ({
  logger,
  now = () => new Date(),
}: AdminMessagesDependencies): AdminMessagesService => {
  const audit = createAuditService(logger);

  return {
    /** One page of the inbox, newest first, with the address of the account each message came from; the look is recorded before the answer. */
    async list(adminId, query, meta) {
      // One more than a page, to know whether there is a next one.
      const found = (await pageOf(query).lean()) as MessageRowOfDb[];
      const page = found.slice(0, MESSAGES_PAGE_SIZE);
      const last = page.at(-1);

      const senderOf = await sendersOf(page);

      // Written BEFORE the answer, and awaited, like every look at other people's data: a look that cannot
      // be recorded does not happen. No text and no address in it - what was read is in the inbox.
      await audit.recordStrict({
        action: 'admin.messages_list',
        actorUserId: adminId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { state: query.state, paged: query.cursor !== undefined, returned: page.length },
      });

      return {
        messages: page.map((row) => adminRowOf(row, senderOf)),
        nextCursor:
          found.length > MESSAGES_PAGE_SIZE && last !== undefined
            ? `${String(lastAtOf(last).getTime())}_${last._id.toString()}`
            : null,
      };
    },

    /** Marks a message handled. The press is recorded before the change, so a change that fails leaves an attempt in the log and never the reverse. */
    async markHandled(adminId, id, meta) {
      const messageId = new Types.ObjectId(id);
      if ((await ContactMessageModel.exists({ _id: messageId })) === null)
        throw new NotFoundError();

      // Written before the change, and awaited: the entry says the operator pressed it, with the message as its
      // target. If the change then fails the request fails, and the log holds an attempt - never the reverse.
      await audit.recordStrict({
        action: 'admin.message_handled',
        actorUserId: adminId,
        targetType: 'contact_message',
        targetId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      // One atomic write that only an open message passes: two operators pressing together change it once.
      const changed = await ContactMessageModel.findOneAndUpdate(
        { _id: messageId, state: 'open' },
        { $set: { state: 'handled', handledAt: now(), handledBy: new Types.ObjectId(adminId) } },
        { returnDocument: 'after' },
      )
        .select('handledAt')
        .lean();
      const current =
        changed ?? (await ContactMessageModel.findById(messageId).select('handledAt').lean());
      const handledAt = current?.handledAt;
      if (handledAt === undefined || handledAt === null) throw new NotFoundError();
      return { id, state: 'handled', handledAt: handledAt.toISOString() };
    },
  };
};
