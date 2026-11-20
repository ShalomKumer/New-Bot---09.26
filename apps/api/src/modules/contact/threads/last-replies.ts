import type { Types } from 'mongoose';
import type { ThreadAuthor } from '@app/shared';
import { ContactReplyModel } from '../contact-reply.model.js';

/** The last reply of a conversation: who wrote it, and its whole text. */
export interface LastReply {
  readonly author: ThreadAuthor;
  readonly text: string;
}

/**
 * The last reply of each of the conversations named, in one query, keyed by the message's id. A conversation with no reply is not in
 * the map: its last message is the first one. The sort is the exact reverse of the index `messageId, createdAt, _id`, which lets the
 * database read it from the index; with `$in` over 50 conversations it may still sort in memory, which is bounded by their replies.
 */
export const lastRepliesOf = async (
  messageIds: readonly Types.ObjectId[],
): Promise<ReadonlyMap<string, LastReply>> => {
  if (messageIds.length === 0) return new Map();
  const found = await ContactReplyModel.aggregate<{
    _id: Types.ObjectId;
    author: ThreadAuthor;
    text: string;
  }>([
    { $match: { messageId: { $in: [...messageIds] } } },
    { $sort: { messageId: -1, createdAt: -1, _id: -1 } },
    { $group: { _id: '$messageId', author: { $first: '$author' }, text: { $first: '$text' } } },
  ]);
  return new Map(found.map((row) => [row._id.toString(), { author: row.author, text: row.text }]));
};
