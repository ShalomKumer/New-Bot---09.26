import { z } from 'zod';

export const userRoleSchema = z.enum(['user', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

/**
 * A suspended user keeps their data but every bot of theirs stops trading. A `closing` account is
 * being deleted: it can do nothing, and a sweep (`admin:finish-deletions`) finishes the erasure if the
 * request that began it was cut off.
 */
export const userStatusSchema = z.enum(['active', 'suspended', 'closing']);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const isAdmin = (role: UserRole): boolean => role === 'admin';
