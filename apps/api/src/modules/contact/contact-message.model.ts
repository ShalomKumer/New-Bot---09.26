import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import {
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_TOPICS,
  CONTACT_VISITOR_MESSAGE_DAYS,
  type ContactTopic,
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

// The operator's inbox: one state, newest first, the id breaking a tie (the cursor is (time, id)).
contactMessageSchema.index({ state: 1, createdAt: -1, _id: -1 });
// A person's own messages: their copy, the erasure with the account, and the limit of messages per day.
contactMessageSchema.index({ userId: 1, createdAt: -1 });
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
};
export const ContactMessageModel: Model<ContactMessage> = model<ContactMessage>(
  'ContactMessage',
  contactMessageSchema,
);
