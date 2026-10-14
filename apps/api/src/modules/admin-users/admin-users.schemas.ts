import { z } from 'zod';
import { legalStandingSchema, userStatusSchema } from '@app/shared';

/** The id of a document the database made: 24 lowercase hex characters. */
export const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/;

/** The most people one page holds. */
export const USERS_PAGE_SIZE = 50;

/** A character below U+0020, or DEL: never part of an address or an id someone types. */
const hasControlCharacter = (text: string): boolean => {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
};

/**
 * `GET /api/admin/users`. Every field is optional and a plain string: a parameter given twice, or an
 * operator object, fails the schema. `q` is the start of an address, or the whole id of an account.
 */
export const listUsersQuerySchema = z
  .object({
    // No control characters: a NUL inside a regular expression is refused by the database, so it
    // would be a 500 instead of the 400 it is.
    q: z
      .string()
      .trim()
      .toLowerCase()
      .min(1)
      .max(254)
      .refine((text) => !hasControlCharacter(text), 'must not contain control characters')
      .optional(),
    status: userStatusSchema.optional(),
    /**
     * Where the account stands on the documents: `pending` has something to accept (the product is closed
     * to it - the gate's own rule), `current` has nothing to accept.
     */
    legal: legalStandingSchema.optional(),
    /** The id of the last person of the page before: the next page starts after it. */
    cursor: z.string().regex(OBJECT_ID_PATTERN).optional(),
  })
  .strict();
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
