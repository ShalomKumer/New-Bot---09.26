import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import { MAIL_KINDS } from './outbox-kinds.js';
import { MAIL_KEPT_MS } from './outbox.constants.js';

/** Where a mail is: waiting (`queued`, also while it is being tried), left, or given up. */
export const MAIL_STATES = ['queued', 'sent', 'given_up'] as const;
export type MailState = (typeof MAIL_STATES)[number];

/**
 * A mail the engine owes a person (docs/engine.md, ADR-8): one row, one mail. It names the person by id and the event by the id of what it is
 * about - never an address, a name or a word of the person's: the letter is built when the mail is sent. A row that was sent or given up stays
 * a week (`doneAt` and the TTL), and goes with the account.
 */
const mailOutboxSchema = new Schema(
  {
    kind: { type: String, required: true, enum: MAIL_KINDS },
    /** Who the mail is for. Read again when it is sent: an account that is gone, closing or suspended gets nothing. */
    userId: { type: Types.ObjectId, ref: 'User', required: true },
    /** The event, unique (`mailKeyOf`): the same event twice is one mail. */
    key: { type: String, required: true, maxlength: 200 },
    /** What the mail is about: a bot, a strategy or an order, by kind. */
    subjectId: { type: Types.ObjectId, required: true },
    /** Our own word for why, for the kinds that have one (a refused alert, an order that waits). */
    reason: { type: String, maxlength: 40 },
    /** A strategy's name as it was at the event, for the kinds about a strategy: the operator's text, never a person's. */
    strategyName: { type: String, maxlength: 120 },
    /** When the event happened: the moment the letter prints, however late it goes. */
    occurredAt: { type: Date, required: true },

    status: { type: String, required: true, enum: MAIL_STATES, default: 'queued' },
    /** The tries so far, counted when a worker TAKES the mail, so a worker that died mid-send still counts. */
    attempts: { type: Number, required: true, default: 0, min: 0 },
    /** The mail is due from this moment. */
    nextAttemptAt: { type: Date, required: true },
    /** A worker holds the mail until this moment; another may take it after. */
    leaseUntil: { type: Date },
    /** The NAME of the last failure (never its text: a provider's error can quote the address). */
    lastError: { type: String, maxlength: 60 },
    /** When it was sent or given up. Set only then, so a waiting row can never expire. */
    doneAt: { type: Date },
  },
  { timestamps: true },
);

/** One row for each event. */
mailOutboxSchema.index({ key: 1 }, { unique: true });
/** What the worker looks for: the mails that are waiting, the oldest due first. */
mailOutboxSchema.index({ status: 1, nextAttemptAt: 1 });
/** Erasing an account's rows. */
mailOutboxSchema.index({ userId: 1 });
/** A row that was sent or given up goes a week later; a row with no `doneAt` never does. */
mailOutboxSchema.index({ doneAt: 1 }, { expireAfterSeconds: MAIL_KEPT_MS / 1000 });

export type MailOutbox = InferSchemaType<typeof mailOutboxSchema>;
export const MailOutboxModel: Model<MailOutbox> = model<MailOutbox>('MailOutbox', mailOutboxSchema);
