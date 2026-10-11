import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';

/**
 * Append-only record of security-relevant actions: who did what, when, from
 * where. Written on sign-in, credential changes, connection changes, and every
 * admin action.
 *
 * Nothing in the application ever updates or deletes these - if an incident
 * happens, this is how we reconstruct exactly what occurred. The one exception:
 * deleting an account removes the readable email addresses from the free-form
 * `metadata` of that person's entries (`account-erasure.ts`), and nothing else.
 */
const auditLogSchema = new Schema(
  {
    /** Absent for anonymous events such as a failed sign-in attempt. */
    actorUserId: { type: Types.ObjectId, ref: 'User', index: true },

    action: { type: String, required: true, maxlength: 100 },

    targetType: { type: String, maxlength: 60 },
    targetId: { type: String, maxlength: 100 },

    outcome: { type: String, required: true, enum: ['success', 'failure'], default: 'success' },

    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 400 },

    /**
     * Extra context. Must never contain credentials, tokens, or anything that
     * could be replayed - the point of this log is to be safe to keep forever.
     */
    metadata: { type: Schema.Types.Mixed },

    createdAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: false },
);

auditLogSchema.index({ createdAt: -1 });
// A person's own log, newest first: the data export reads it capped, and anyone can add rows to it.
auditLogSchema.index({ actorUserId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export type AuditLog = InferSchemaType<typeof auditLogSchema>;
export const AuditLogModel: Model<AuditLog> = model<AuditLog>('AuditLog', auditLogSchema);
