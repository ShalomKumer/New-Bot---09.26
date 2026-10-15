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
    actorUserId: { type: Types.ObjectId, ref: 'User' },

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

// Every index ends in `_id`: the operator's log (`admin-audit`) pages through entries that share a
// millisecond by (time, id), and an index without the id cannot serve that order, so the database would
// read and sort the whole range to return 50 rows - on a log that only grows. (Each one still serves a
// sort by time alone, which is what a person's page, the data export and the other readers ask.)
auditLogSchema.index({ createdAt: -1, _id: -1 });
// A person's own log, newest first: the data export reads it capped, and anyone can add rows to it. It
// is also every read by `actorUserId` alone (a prefix), so the field needs no index of its own.
auditLogSchema.index({ actorUserId: 1, createdAt: -1, _id: -1 });
auditLogSchema.index({ action: 1, createdAt: -1, _id: -1 });
// What was done TO an account (who looked at a person): only the rows that name a target hold a key.
auditLogSchema.index(
  { targetId: 1, createdAt: -1, _id: -1 },
  { partialFilterExpression: { targetId: { $exists: true } } },
);
// "Failures only", the question asked most: a small index of the failures alone, so a flood of successes
// cannot push them far from the front of the plain index.
auditLogSchema.index(
  { outcome: 1, createdAt: -1, _id: -1 },
  { partialFilterExpression: { outcome: 'failure' } },
);

export type AuditLog = InferSchemaType<typeof auditLogSchema>;
export const AuditLogModel: Model<AuditLog> = model<AuditLog>('AuditLog', auditLogSchema);
