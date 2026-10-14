import { z } from 'zod';
import { userStatusSchema } from '@app/shared';

/** The id of a document the database made: 24 lowercase hex characters. */
export const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/;

/** The most people one page holds. */
export const USERS_PAGE_SIZE = 50;

/**
 * `GET /api/admin/users`. Every field is optional and a plain string: a parameter given twice, or an
 * operator object, fails the schema. `q` is the start of an address, or the whole id of an account.
 */
export const listUsersQuerySchema = z
  .object({
    q: z.string().trim().toLowerCase().min(1).max(254).optional(),
    status: userStatusSchema.optional(),
    /** The id of the last person of the page before: the next page starts after it. */
    cursor: z.string().regex(OBJECT_ID_PATTERN).optional(),
  })
  .strict();
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
