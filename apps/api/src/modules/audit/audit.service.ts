import type { Types } from 'mongoose';
import type { AuditAction, AuditOutcome } from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import { AuditLogModel } from './audit-log.model.js';

export interface AuditEntry {
  /** From the one list (`AUDIT_ACTIONS`): the operator's log filters on it and labels each one. */
  readonly action: AuditAction;
  readonly outcome?: AuditOutcome;
  readonly actorUserId?: Types.ObjectId | string;
  readonly targetType?: string;
  readonly targetId?: string;
  readonly ip?: string | undefined;
  readonly userAgent?: string | undefined;
  /** Must never contain credentials, tokens, or anything replayable. */
  readonly metadata?: Record<string, unknown>;
}

export interface AuditService {
  /** Fire-and-forget. A failure to write the audit log is logged, never thrown. */
  record(entry: AuditEntry): void;
  /**
   * Awaited: resolves once the entry is written and REJECTS if it could not be. For an action that must
   * not happen unrecorded - a look at other people's data - where the caller writes the entry before it
   * answers, so a record that failed is a request that fails.
   */
  recordStrict(entry: AuditEntry): Promise<void>;
}

/** The stored document of an entry: only the fields the caller gave, and the outcome is success unless it says otherwise. */
const documentOf = (entry: AuditEntry) => ({
  action: entry.action,
  outcome: entry.outcome ?? 'success',
  ...(entry.actorUserId !== undefined ? { actorUserId: entry.actorUserId } : {}),
  ...(entry.targetType !== undefined ? { targetType: entry.targetType } : {}),
  ...(entry.targetId !== undefined ? { targetId: entry.targetId } : {}),
  ...(entry.ip !== undefined ? { ip: entry.ip } : {}),
  ...(entry.userAgent !== undefined ? { userAgent: entry.userAgent } : {}),
  ...(entry.metadata !== undefined ? { metadata: entry.metadata } : {}),
});

/**
 * The audit trail must never be the reason a request fails - but it must also
 * never fail silently, so every write error is logged at error level. (`recordStrict` is the
 * deliberate exception: its caller chose to fail with it.)
 */
export const createAuditService = (logger: Logger): AuditService => ({
  /** Fire and forget: a failed write is logged, never thrown at the request. */
  record: (entry) => {
    void AuditLogModel.create(documentOf(entry)).catch((error: unknown) => {
      logger.error({ err: error, action: entry.action }, 'Failed to write audit log entry');
    });
  },
  /** Awaited, and a failed write is thrown: for a look that must not happen without a record. */
  recordStrict: async (entry) => {
    await AuditLogModel.create(documentOf(entry));
  },
});
