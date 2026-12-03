import type { Logger } from '../../platform/logger.js';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import { mailKeyOf, subjectOf, type MailRequest } from './outbox-kinds.js';
import { MailOutboxModel } from './outbox.model.js';

/** What putting a mail in the outbox did: it is there now (`queued`), it already was (`duplicate`), or it could not be written (`failed`, logged). */
export type EnqueueOutcome = 'queued' | 'duplicate' | 'failed';

export interface EnqueueDependencies {
  readonly logger: Logger;
  /** The clock; tests move it. */
  readonly now?: () => Date;
}

/** The row a request becomes: due at once, nothing tried yet. */
const rowOf = (request: MailRequest, at: Date) => ({
  kind: request.kind,
  userId: request.userId,
  key: mailKeyOf(request),
  subjectId: subjectOf(request),
  ...('reason' in request ? { reason: request.reason } : {}),
  ...('strategyName' in request ? { strategyName: request.strategyName } : {}),
  occurredAt: request.occurredAt,
  status: 'queued' as const,
  attempts: 0,
  nextAttemptAt: at,
});

/**
 * Puts one mail in the outbox (docs/engine.md, ADR-8): a plain write to the database, so the step that calls it never waits for a mail provider.
 * It NEVER rejects - the change the mail is about is already written, and a mail that cannot be queued must not undo it or stop the step - and a
 * failure is logged by the kind of mail and the name of the error only. The same event twice is one mail (`duplicate`).
 */
export const enqueueMail = async (
  request: MailRequest,
  { logger, now = () => new Date() }: EnqueueDependencies,
): Promise<EnqueueOutcome> => {
  try {
    await MailOutboxModel.create(rowOf(request, now()));
    return 'queued';
  } catch (error) {
    if (isDuplicateKeyError(error)) return 'duplicate';
    logger.error(
      { kind: request.kind, error: error instanceof Error ? error.name : 'unknown' },
      'A mail could not be put in the outbox',
    );
    return 'failed';
  }
};

/** Puts many mails of one event in the outbox (a strategy's owners) in one write. Never rejects; returns how many are newly queued. */
export const enqueueMails = async (
  requests: readonly MailRequest[],
  { logger, now = () => new Date() }: EnqueueDependencies,
): Promise<number> => {
  if (requests.length === 0) return 0;
  const at = now();
  try {
    const written = await MailOutboxModel.insertMany(
      requests.map((request) => rowOf(request, at)),
      { ordered: false },
    );
    return written.length;
  } catch (error) {
    // The driver gives one write error as itself and several as a list, and the error's own code sits in `err` or on the object.
    type WriteFault = { code?: unknown; err?: { code?: unknown } };
    const raw = (error as { writeErrors?: WriteFault | readonly WriteFault[] }).writeErrors;
    const writeErrors: readonly WriteFault[] =
      raw === undefined ? [] : Array.isArray(raw) ? raw : [raw as WriteFault];
    const inserted = (error as { insertedDocs?: readonly unknown[] }).insertedDocs;
    // Unordered: every row that could be written was. A row that was already there is no failure.
    if (writeErrors.length > 0 && writeErrors.every((e) => (e.code ?? e.err?.code) === 11000)) {
      return inserted?.length ?? 0;
    }
    logger.error(
      { kind: requests[0]?.kind, error: error instanceof Error ? error.name : 'unknown' },
      'Mails could not be put in the outbox',
    );
    return inserted?.length ?? 0;
  }
};
