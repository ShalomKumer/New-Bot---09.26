import { MailOutboxModel } from '../../../mail-outbox/outbox.model.js';
import { GIVEN_UP_WINDOW_MS } from '../../ops.constants.js';
import type { Problem } from '../problem.types.js';

/**
 * Mails the engine's outbox gave up on within the last day. The problem ends a day after the last of them. A mail sent directly (a
 * verification, a reset) is not in the outbox and is not counted.
 */
export const observeGivenUpMails = async (now: Date): Promise<Problem[]> => {
  const count = await MailOutboxModel.countDocuments({
    status: 'given_up',
    doneAt: { $gt: new Date(now.getTime() - GIVEN_UP_WINDOW_MS) },
  });
  return count > 0 ? [{ kind: 'mails_given_up', count }] : [];
};
