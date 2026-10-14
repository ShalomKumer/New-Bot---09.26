import { Types } from 'mongoose';
import { looksLikeSecret } from '@app/shared';
import { AppError, TooManyRequestsError } from '../../platform/http/errors.js';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ContactMessageModel } from './contact-message.model.js';
import type { AccountMessageInput, VisitorMessageInput } from './contact.schemas.js';

/** The most messages one sender (an account, or an address) can leave in a day. */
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
  /** Replaceable in a test; the real clock otherwise. */
  readonly now?: () => Date;
}

export const createContactService = ({
  logger,
  now = () => new Date(),
}: ContactDependencies): ContactService => {
  const audit = createAuditService(logger);

  /** The same for both senders: refuse a key, hold the daily limit, store, record that it was sent. */
  const store = async (
    sender: { readonly userId: Types.ObjectId } | { readonly email: string },
    input: { readonly topic: AccountMessageInput['topic']; readonly message: string },
    meta: RequestMeta,
  ): Promise<void> => {
    if (looksLikeSecret(input.message)) throw new MessageLooksLikeSecretError();

    const since = new Date(now().getTime() - DAY_MS);
    const recent = await ContactMessageModel.countDocuments({
      ...sender,
      createdAt: { $gte: since },
    });
    if (recent >= MAX_MESSAGES_PER_DAY) {
      throw new TooManyRequestsError('Too many messages today - try again tomorrow');
    }

    await ContactMessageModel.create({ ...sender, topic: input.topic, message: input.message });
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
    sendAsVisitor: (input, meta) => store({ email: input.email }, input, meta),
    sendAsAccount: (userId, input, meta) =>
      store({ userId: new Types.ObjectId(userId) }, input, meta),
  };
};
