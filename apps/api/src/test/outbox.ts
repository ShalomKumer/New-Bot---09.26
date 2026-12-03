import { createLetterMailer } from '../platform/mail/letter/letter-mailer.js';
import type { MemoryMailer } from '../platform/mail/mailer.js';
import { sendDueMails, type SendTickResult } from '../modules/mail-outbox/send-due-mails.js';
import { createTestEnv, createTestLogger } from './helpers.js';

/**
 * What the worker's outbox loop does, run by hand for a test: sends every mail that is due into a memory mailer, tick after tick until a tick finds
 * nothing to do (a mail that failed is set for later, so a failing provider ends the loop too). The engine's mails no longer leave in the step that
 * wrote the change - they wait in the outbox - so a test that reads what was sent drains it first.
 */
export const drainOutbox = async ({
  mailer,
  now = () => new Date(),
  limit,
}: {
  readonly mailer: MemoryMailer;
  readonly now?: () => Date;
  readonly limit?: number;
}): Promise<SendTickResult> => {
  const env = createTestEnv();
  const total = { sent: 0, retried: 0, givenUp: 0, dropped: 0 };
  for (let tick = 0; tick < 50; tick += 1) {
    const result = await sendDueMails({
      mailer: createLetterMailer({ mailer, webAppUrl: env.WEB_APP_URL }),
      logger: createTestLogger(env),
      webAppUrl: env.WEB_APP_URL,
      now,
      ...(limit !== undefined ? { limit } : {}),
    });
    total.sent += result.sent;
    total.retried += result.retried;
    total.givenUp += result.givenUp;
    total.dropped += result.dropped;
    if (result.sent + result.retried + result.givenUp + result.dropped === 0) break;
  }
  return total;
};
