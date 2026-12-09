import type { Types } from 'mongoose';
import { HELD_ORDER_REASONS, type HeldReason, type WebhookRefusalReason } from '@app/shared';

/**
 * The mails the engine sends, as a closed list (docs/engine.md, ADR-8). A kind is not a template: it names which letter is built when the mail
 * is sent, and from what. A mail that carries a single-use link is not here and never goes through the outbox - it would put a content in the
 * database that the database must never keep.
 */
export const MAIL_KINDS = [
  'key_rejected',
  'strategy_deactivated',
  'strategy_reactivated',
  'alert_refused',
  'buy_failed_no_funds',
  'order_held',
  'order_unconfirmed',
  'contact_waiting',
] as const;
export type MailKind = (typeof MAIL_KINDS)[number];

/**
 * The window of the mail that tells an admin something waits in the inbox: one clock hour, and one mail per admin in it (the unique key
 * of the row is the limit). A message that comes in the same hour is not mailed - the first mail said the inbox holds one, and the inbox
 * shows them all - so a burst at the contact form cannot fill the operator's mailbox.
 */
export const CONTACT_WAITING_WINDOW_MS = 60 * 60_000;

/**
 * Why an order waits for its owner: the same closed list as the order's stored `heldReason` (`HELD_ORDER_REASONS` of `@app/shared`) - the four of
 * an exchange that did not answer (`outage/hold-order.ts`) and `key_rejected` (`execution/hold-for-key.ts`).
 */
export const ORDER_HELD_REASONS = HELD_ORDER_REASONS;
export type OrderHeldReason = HeldReason;

/**
 * Why an order that was sent ended with its result never learned, for the endings its owner is told about (`order-endings.ts` names the same
 * three: a type there keeps the two lists equal). The other endings of this kind - the bot was deleted, moved or stopped - are the owner's own
 * doing and are not mailed.
 */
export const ORDER_UNCONFIRMED_REASONS = ['possible_trade', 'could_not_ask', 'still_open'] as const;
export type OrderUnconfirmedReason = (typeof ORDER_UNCONFIRMED_REASONS)[number];

/**
 * One mail to be queued: who it is for, what it is about, and WHEN the event happened. The time is the event's own, so a mail that goes out
 * hours late still says when it happened. Nothing here is an address or a word of a person: the letter is built from the account and the
 * order as they are when it is sent.
 */
export type MailRequest =
  | {
      readonly kind: 'key_rejected';
      readonly userId: Types.ObjectId;
      /** The bot whose key the exchange refused. */
      readonly connectionId: Types.ObjectId;
      readonly occurredAt: Date;
    }
  | {
      readonly kind: 'strategy_deactivated' | 'strategy_reactivated';
      readonly userId: Types.ObjectId;
      readonly strategyId: Types.ObjectId;
      /** The strategy's name as it was at the event: the operator's own text, kept so the mail says what the owner saw. */
      readonly strategyName: string;
      readonly occurredAt: Date;
    }
  | {
      readonly kind: 'alert_refused';
      /** An active admin. */
      readonly userId: Types.ObjectId;
      readonly strategyId: Types.ObjectId;
      readonly strategyName: string;
      readonly reason: WebhookRefusalReason;
      readonly occurredAt: Date;
    }
  | {
      readonly kind: 'buy_failed_no_funds';
      readonly userId: Types.ObjectId;
      readonly orderId: Types.ObjectId;
      readonly occurredAt: Date;
    }
  | {
      readonly kind: 'order_held';
      readonly userId: Types.ObjectId;
      readonly orderId: Types.ObjectId;
      readonly reason: OrderHeldReason;
      readonly occurredAt: Date;
    }
  | {
      readonly kind: 'order_unconfirmed';
      readonly userId: Types.ObjectId;
      readonly orderId: Types.ObjectId;
      readonly reason: OrderUnconfirmedReason;
      readonly occurredAt: Date;
    }
  | {
      readonly kind: 'contact_waiting';
      /** An active admin. The mail names no message, no sender and no text: the inbox is where they are read. */
      readonly userId: Types.ObjectId;
      /** When the message (or the reply that gave the support the turn) was written. */
      readonly occurredAt: Date;
    };

/** What a request is about: the one id the letter is built from. */
export const subjectOf = (request: MailRequest): Types.ObjectId => {
  switch (request.kind) {
    case 'key_rejected':
      return request.connectionId;
    case 'strategy_deactivated':
    case 'strategy_reactivated':
    case 'alert_refused':
      return request.strategyId;
    case 'buy_failed_no_funds':
    case 'order_held':
    case 'order_unconfirmed':
      return request.orderId;
    case 'contact_waiting':
      // The admin themself: the letter is built from the inbox as it is when the mail is sent, so the row never points at a visitor's message.
      return request.userId;
  }
};

/**
 * The key under which a request is stored, unique: it names the EVENT, not only its subject, so the same event twice is one mail and two events
 * are two. A bot paused for its key twice, an order held, renewed and held again, and a strategy switched off, on and off within the week are
 * each two mails; a failed buy and an order that ended unconfirmed are final, so their order alone names them.
 */
export const mailKeyOf = (request: MailRequest): string => {
  const at = String(request.occurredAt.getTime());
  const who = request.userId.toString();
  const subject = subjectOf(request).toString();
  switch (request.kind) {
    case 'buy_failed_no_funds':
    case 'order_unconfirmed':
      return `${request.kind}:${subject}`;
    case 'contact_waiting':
      // The hour is the limit: the same admin in the same clock hour is the same key, whatever the moment of the message inside it.
      return `${request.kind}:${who}:${Math.floor(request.occurredAt.getTime() / CONTACT_WAITING_WINDOW_MS)}`;
    default:
      return `${request.kind}:${subject}:${who}:${at}`;
  }
};
