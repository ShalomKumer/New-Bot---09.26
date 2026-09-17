import type { Types } from 'mongoose';
import type { Logger } from '../../platform/logger.js';
import { AuditLogModel } from './audit-log.model.js';

export interface AuditEntry {
  readonly action: string;
  readonly outcome?: 'success' | 'failure';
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
}

/**
 * The audit trail must never be the reason a request fails - but it must also
 * never fail silently, so every write error is logged at error level.
 */
export const createAuditService = (logger: Logger): AuditService => ({
  record: (entry) => {
    void AuditLogModel.create({
      action: entry.action,
      outcome: entry.outcome ?? 'success',
      ...(entry.actorUserId !== undefined ? { actorUserId: entry.actorUserId } : {}),
      ...(entry.targetType !== undefined ? { targetType: entry.targetType } : {}),
      ...(entry.targetId !== undefined ? { targetId: entry.targetId } : {}),
      ...(entry.ip !== undefined ? { ip: entry.ip } : {}),
      ...(entry.userAgent !== undefined ? { userAgent: entry.userAgent } : {}),
      ...(entry.metadata !== undefined ? { metadata: entry.metadata } : {}),
    }).catch((error: unknown) => {
      logger.error({ err: error, action: entry.action }, 'Failed to write audit log entry');
    });
  },
});
