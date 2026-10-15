import { z } from 'zod';
import { auditActionSchema, auditOutcomeSchema } from '@app/shared';
import { OBJECT_ID_PATTERN } from '../admin-users/admin-users.schemas.js';

/** The most entries one page holds. */
export const AUDIT_PAGE_SIZE = 50;

/** Where the next page starts: the time of the last entry in milliseconds, `_`, and the id of that entry. */
export const CURSOR_PATTERN = /^(\d{1,15})_([0-9a-f]{24})$/;

/** A moment as `Date#toISOString` writes it (UTC, `Z`): what the web app sends, and the only form read. */
const instant = z
  .string()
  .datetime()
  .transform((text) => new Date(text))
  .refine((date) => !Number.isNaN(date.getTime()), 'must be a real moment');

/**
 * `GET /api/admin/audit`. Every field is optional and a plain string: a parameter given twice, or an
 * operator object (`?actor[$ne]=x`), fails the schema, and so does any action that is not on the one list.
 * `to` is exclusive, `from` inclusive.
 */
export const listAuditQuerySchema = z
  .object({
    action: auditActionSchema.optional(),
    outcome: auditOutcomeSchema.optional(),
    /** The person whose own log it is (the entries made under their account). */
    actor: z.string().regex(OBJECT_ID_PATTERN).optional(),
    /** The person the entries were ABOUT: who looked at them. */
    target: z.string().regex(OBJECT_ID_PATTERN).optional(),
    from: instant.optional(),
    to: instant.optional(),
    cursor: z.string().regex(CURSOR_PATTERN).optional(),
  })
  .strict()
  .refine((query) => query.from === undefined || query.to === undefined || query.from < query.to, {
    message: 'from must be before to',
    path: ['to'],
  });
export type ListAuditQuery = z.infer<typeof listAuditQuerySchema>;
