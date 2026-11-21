import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import {
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_TOPICS,
  CONTACT_VISITOR_MESSAGE_DAYS,
  THREAD_AUTHORS,
  type ContactTopic,
  type ThreadAuthor,
} from '@app/shared';

export const MESSAGE_STATES = ['open', 'handled'] as const;
export type MessageState = (typeof MESSAGE_STATES)[number];

/** How long a message from a visitor is kept: it holds an address nobody proved, and no account to go with it. */
export const VISITOR_MESSAGE_TTL_SECONDS = CONTACT_VISITOR_MESSAGE_DAYS * 24 * 60 * 60;

/**
 * A message to the operator, from the contact page.
 *
 * Two kinds of sender, told apart by which field is set - exactly one of them:
 * - `userId`: a signed-in account. The address is read from the account when the operator looks, never
 *   copied here, so a changed address is followed and a deleted account takes its messages with it.
 * - `email`: a visitor, who may be unable to sign in (that is the reason many write). The address is only
 *   what was typed: nobody proved the inbox is theirs, and the operator sees it as such. These rows expire
 *   (`VISITOR_MESSAGE_TTL_SECONDS`) and go early with a deleted account that had the address.
 *
 * The text is plain text: it is stored as typed and shown as text, never as markup.
 */
const contactMessageSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User' },
    email: { type: String, lowercase: true, trim: true, maxlength: 254 },

    topic: { type: String, required: true, enum: CONTACT_TOPICS },
    message: { type: String, required: true, maxlength: CONTACT_MESSAGE_MAX_LENGTH },

    state: { type: String, required: true, enum: MESSAGE_STATES, default: 'open' },
    handledAt: { type: Date },
    /** The operator who marked it handled. Never given to the sender. */
    handledBy: { type: Types.ObjectId, ref: 'User' },

    // The conversation that follows a message of an ACCOUNT (`contact-reply.model.ts`; a visitor's message has none).
    /**
     * The time of the LAST message of the conversation - the first one, then each reply - and nothing else: the inbox and the person's
     * list are ordered by it, and a reply is new to the person when it is later than `readAt`. Marking a message handled does not move it.
     * Rows written before the conversation existed get it from `createdAt` (`backfillMessageActivity`, run by `db:indexes`).
     */
    activityAt: { type: Date, required: true, default: () => new Date() },
    /** Who wrote the last reply; absent while the first message is the only one (the person's). */
    lastReplyBy: { type: String, enum: THREAD_AUTHORS },
    /** When the person last opened the conversation: a support reply later than this is new to them. */
    readAt: { type: Date },
    /** When a message of the person opened a handled conversation again. */
    reopenedAt: { type: Date },
  },
  { timestamps: true },
);

contactMessageSchema.pre('validate', function preValidate() {
  const fromAccount = this.userId !== undefined && this.userId !== null;
  const fromVisitor = typeof this.email === 'string' && this.email.length > 0;
  if (fromAccount === fromVisitor) {
    throw new Error('A message is from an account or from a visitor with an address - exactly one');
  }
});

// The operator's inbox: one state, the latest message first, the id breaking a tie (the cursor is (time, id)). It took the place
// of the same index on `createdAt`, which `db:indexes` drops (the inbox no longer reads by the time a message was first written).
contactMessageSchema.index({ state: 1, activityAt: -1, _id: -1 });
// A person's own messages: their copy, the erasure with the account, and the limit of messages per day.
contactMessageSchema.index({ userId: 1, createdAt: -1 });
// A person's conversations, the one with the latest message first, the id breaking a tie (the cursor is (time, id)).
contactMessageSchema.index({ userId: 1, activityAt: -1, _id: -1 });
// The same by address, for a visitor: the limit per day, and the erasure with an account that had the address.
contactMessageSchema.index(
  { email: 1, createdAt: -1 },
  { partialFilterExpression: { email: { $exists: true } } },
);
// A visitor's message expires; an account's does not (it goes with the account).
contactMessageSchema.index(
  { createdAt: 1 },
  {
    expireAfterSeconds: VISITOR_MESSAGE_TTL_SECONDS,
    partialFilterExpression: { email: { $exists: true } },
  },
);

export type ContactMessage = InferSchemaType<typeof contactMessageSchema> & {
  readonly topic: ContactTopic;
  readonly lastReplyBy?: ThreadAuthor | null;
};
export const ContactMessageModel: Model<ContactMessage> = model<ContactMessage>(
  'ContactMessage',
  contactMessageSchema,
);

/** The time of the last message of a conversation; a row written before the conversation existed has its own (`createdAt`). */
export const lastMessageAtOf = (row: {
  readonly activityAt?: Date | null;
  readonly createdAt: Date;
}): Date => row.activityAt ?? row.createdAt;
