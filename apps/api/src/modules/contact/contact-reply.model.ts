import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { CONTACT_MESSAGE_MAX_LENGTH, THREAD_AUTHORS, type ThreadAuthor } from '@app/shared';

/**
 * One message inside a conversation that a signed-in account started from the contact page (`docs/design/support-thread.md`): the
 * person's next line, or the support's answer. The first message of the conversation stays the `ContactMessage` itself; these are
 * the ones after it, in time order.
 *
 * - `userId` is the account that OWNS the conversation, on every reply, the support's too: the person's copy holds the support's
 *   answers, the deletion of the account erases them all, and the daily limit counts on it. A visitor's message has no conversation,
 *   so no reply ever has an address in it.
 * - `operatorId` is the operator who wrote a support reply, for the security log's sake only. It is never given to the person (they
 *   see "התמיכה"), and never in their copy.
 *
 * The text is plain text: stored as typed and shown as text, never as markup.
 */
const contactReplySchema = new Schema(
  {
    messageId: { type: Types.ObjectId, ref: 'ContactMessage', required: true },
    userId: { type: Types.ObjectId, ref: 'User', required: true },
    author: { type: String, required: true, enum: THREAD_AUTHORS },
    text: { type: String, required: true, maxlength: CONTACT_MESSAGE_MAX_LENGTH },
    /** Who answered, when the support did. Never leaves for the person. */
    operatorId: { type: Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

contactReplySchema.pre('validate', function preValidate() {
  const bySupport = this.author === 'support';
  const hasOperator = this.operatorId !== undefined && this.operatorId !== null;
  if (bySupport !== hasOperator) {
    throw new Error('A support reply names its operator, and a reply of the person names none');
  }
});

// One conversation in the order it was written, the id breaking a tie.
contactReplySchema.index({ messageId: 1, createdAt: 1, _id: 1 });
// The person's own replies: their copy, the erasure with the account, and the limit of replies a day.
contactReplySchema.index({ userId: 1, createdAt: -1, _id: -1 });

export type ContactReply = InferSchemaType<typeof contactReplySchema> & {
  readonly author: ThreadAuthor;
};
export const ContactReplyModel: Model<ContactReply> = model<ContactReply>(
  'ContactReply',
  contactReplySchema,
);
