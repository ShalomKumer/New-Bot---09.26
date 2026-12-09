import { Types } from 'mongoose';
import { looksLikeSecret } from '@app/shared';
import { AppError, TooManyRequestsError, UnauthorizedError } from '../../platform/http/errors.js';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { UserModel } from '../users/user.model.js';
import { ContactMessageModel } from './contact-message.model.js';
import type { AccountMessageInput, VisitorMessageInput } from './contact.schemas.js';
import type { SupportNotifier } from './notify/support-notifier.js';

/**
 * The most messages one ACCOUNT can leave in a day. Not for a visitor: the address a visitor types is not proof of
 * anything, so a cap on it would let a stranger use up somebody else's way to write (someone who cannot sign in,
 * most of all) and would be walked around with `+tag` anyway. A visitor is held by the limit per IP on the route
 * (`contact.routes.ts`), and a captcha belongs to stage 7. The count is not atomic: a burst of requests at the same
 * moment may leave a few above the cap, which is fine for what it protects.
 */
export const MAX_MESSAGES_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The text holds something shaped like an exchange key. It is refused, and never stored. */
export class MessageLooksLikeSecretError extends AppError {
  constructor() {
    super('The message holds something that looks like a key', 400, 'CONTACT_LOOKS_LIKE_SECRET');
  }
}

export interface ContactService {
  /** A visitor's message. The same answer whoever the address belongs to: it is never looked up. */
  sendAsVisitor(input: VisitorMessageInput, meta: RequestMeta): Promise<void>;
  /** A signed-in account's message. The operator reads the address from the account itself. */
  sendAsAccount(userId: string, input: AccountMessageInput, meta: RequestMeta): Promise<void>;
}

export interface ContactDependencies {
  readonly logger: Logger;
  /** Tells the admins that a message waits; never rejects. */
  readonly notifier: SupportNotifier;
  /** Replaceable in a test; the real clock otherwise. */
  readonly now?: () => Date;
}

/** Builds the contact service: one write for both senders, a key-shaped text refused, an account held to its daily limit. */
export const createContactService = ({
  logger,
  notifier,
  now = () => new Date(),
}: ContactDependencies): ContactService => {
  const audit = createAuditService(logger);

  /** The same for both senders: refuse a key, hold an account to the daily limit, store, record that it was sent. */
  const store = async (
    sender: { readonly userId: Types.ObjectId } | { readonly email: string },
    input: { readonly topic: AccountMessageInput['topic']; readonly message: string },
    meta: RequestMeta,
  ): Promise<void> => {
    if (looksLikeSecret(input.message)) throw new MessageLooksLikeSecretError();

    if ('userId' in sender) {
      const since = new Date(now().getTime() - DAY_MS);
      const recent = await ContactMessageModel.countDocuments({
        userId: sender.userId,
        createdAt: { $gte: since },
      });
      if (recent >= MAX_MESSAGES_PER_DAY) {
        throw new TooManyRequestsError('Too many messages today - try again tomorrow');
      }
    }

    const created = await ContactMessageModel.create({
      ...sender,
      topic: input.topic,
      message: input.message,
      // The first message is the last one of its conversation, until a reply comes.
      activityAt: now(),
    });

    // The write may have raced the deletion of the account (`account-erasure.ts` sweeps what exists when it runs):
    // look again now that the row exists, and take it back out when the owner is no longer active - free text is
    // not left behind for an account that is gone.
    if (
      'userId' in sender &&
      (await UserModel.exists({ _id: sender.userId, status: 'active' })) === null
    ) {
      await ContactMessageModel.deleteOne({ _id: created._id });
      throw new UnauthorizedError();
    }

    // Only now, when the message is certain to stay: the admins are told that something waits (a mail with no word of it).
    await notifier.waiting(created.activityAt);

    // The topic and who it came from, never the text or the address: the log is kept for years.
    audit.record({
      action: 'contact.message_sent',
      ...('userId' in sender ? { actorUserId: sender.userId } : {}),
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { topic: input.topic, from: 'userId' in sender ? 'account' : 'visitor' },
    });
  };

  return {
    /** A message from a visitor: the address is the one typed, and it is unproven. */
    sendAsVisitor: (input, meta) => store({ email: input.email }, input, meta),
    /** A message from a signed-in account: no address is stored, it is read from the account. */
    sendAsAccount: (userId, input, meta) =>
      store({ userId: new Types.ObjectId(userId) }, input, meta),
  };
};
