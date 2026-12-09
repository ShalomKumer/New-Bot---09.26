import type { Logger } from '../../../platform/logger.js';
import { enqueueMails } from '../../mail-outbox/enqueue-mail.js';
import type { MailRequest } from '../../mail-outbox/outbox-kinds.js';
import { UserModel } from '../../users/user.model.js';

export interface SupportNotifier {
  /**
   * Tells every active, verified admin that something waits in the inbox: a message just came in, or the person answered after the
   * support (or opened a handled conversation again). Never rejects, and the write it follows is never undone by it: the message is
   * already stored, and a mail that cannot be queued is only logged. `at` is the moment the message was written.
   */
  waiting(at: Date): Promise<void>;
}

export interface SupportNotifierDependencies {
  readonly logger: Logger;
  /** The clock; tests move it. */
  readonly now?: () => Date;
}

/**
 * Builds the notifier of the inbox. It puts one `contact_waiting` row per admin in the outbox (`docs/engine.md`, ADR-8): a plain write, so
 * the person who wrote never waits for a mail provider, and the worker sends it with its retries. The limit of one mail an hour for each
 * admin is the unique key of the row (`mailKeyOf`), so a message in the same hour is a row that already exists - not a failure and not a
 * line in the log. The letter is built when it is sent, from the inbox as it is then, and carries nothing a person wrote.
 */
export const createSupportNotifier = ({
  logger,
  now = () => new Date(),
}: SupportNotifierDependencies): SupportNotifier => ({
  waiting: async (at) => {
    try {
      const admins = await UserModel.find({ role: 'admin', status: 'active', emailVerified: true })
        .select('_id')
        .lean();
      const requests = admins.map((admin): MailRequest => ({
        kind: 'contact_waiting',
        userId: admin._id,
        occurredAt: at,
      }));
      await enqueueMails(requests, { logger, now });
    } catch (error) {
      logger.error(
        { error: error instanceof Error ? error.name : 'unknown' },
        'Could not queue the inbox mails',
      );
    }
  },
});
